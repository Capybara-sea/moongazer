// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

//! Browser-based Hutao Passport authorization and user-selected wish restoration.

mod oauth;
mod vault;

use chrono::DateTime;
use reqwest::{Client, Response, StatusCode, Url, redirect::Policy};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use storage::Wish;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::snapshots::Storage;
use crate::wishes::{GACHA_TYPES, now_ms};
use oauth::{BASE, Pending, TokenGate};

const MAX_RESTORE_RECORDS: usize = 250_000;
const MAX_RESPONSE_BYTES: usize = 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RestoreError {
    AccessDenied,
    InsufficientScope,
    RateLimited,
    CredentialStore,
    ProtocolConflict,
    SessionExpired,
    ServiceUnavailable,
    InvalidSelection,
    InvalidBackup,
    BackupTooLarge,
    Canceled,
    Storage,
}

#[derive(Default)]
pub struct RestoreState {
    current: Mutex<Option<Attempt>>,
    gate: TokenGate,
}

struct Attempt {
    id: Arc<str>,
    phase: AttemptPhase,
}

enum AttemptPhase {
    Ready,
    LoggingIn(Option<Pending>),
    Active(Arc<Passport>),
}

struct Passport {
    client: Client,
    key: String,
}

struct LoginResult {
    passport: Passport,
    entries: Vec<BackupEntry>,
    grant: Option<oauth::Grant>,
}

#[derive(Deserialize)]
struct Identity {
    sub: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CloudEntry {
    uid: String,
    item_count: usize,
    // ASP.NET may omit a false/default value.
    #[serde(default)]
    excluded: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    uid: u64,
    item_count: usize,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Restored {
    uid: u64,
    added: usize,
    known: usize,
    unknown_items: usize,
}

#[tauri::command]
pub async fn begin_hutao_restore(
    state: State<'_, RestoreState>,
    attempt: String,
) -> Result<(), RestoreError> {
    let mut current = state.lock()?;
    if current.as_ref().is_some_and(|a| *a.id == attempt) {
        return Err(RestoreError::Canceled);
    }
    *current = Some(Attempt {
        id: Arc::from(attempt),
        phase: AttemptPhase::Ready,
    });
    Ok(())
}

#[tauri::command]
pub async fn login_hutao_restore(
    app: AppHandle,
    state: State<'_, RestoreState>,
    attempt: String,
    force_login: bool,
) -> Result<Vec<BackupEntry>, RestoreError> {
    let ticket = state.claim(&attempt)?;
    let result = login(&app, &state, &ticket, force_login).await;
    // Serialize publication against refresh, then atomically check the attempt and publish the grant.
    state
        .gate
        .finish(|| state.finish_login(&ticket, result, vault::save))
        .await
}

async fn login(
    app: &AppHandle,
    state: &RestoreState,
    ticket: &Arc<str>,
    force_login: bool,
) -> Result<LoginResult, RestoreError> {
    vault::initialize(&app.config().identifier)?;
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = Client::builder()
        .user_agent(crate::user_agent::moongazer())
        .https_only(true)
        .redirect(Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|_| RestoreError::ServiceUnavailable)?;
    if !force_login && let Some(key) = state.gate.saved_key().await? {
        let old = Passport {
            client: client.clone(),
            key,
        };
        match old.entries(state).await {
            Ok(entries) => {
                return Ok(LoginResult {
                    passport: old,
                    entries,
                    grant: None,
                });
            }
            Err(RestoreError::SessionExpired | RestoreError::InsufficientScope) => {}
            Err(e) => return Err(e),
        }
    }

    crate::protocol::ensure_registered().map_err(|error| {
        if error.kind() == std::io::ErrorKind::AlreadyExists {
            RestoreError::ProtocolConflict
        } else {
            RestoreError::ServiceUnavailable
        }
    })?;
    let (pending, flow) = oauth::start()?;
    {
        let mut current = state.lock()?;
        let active = matching(&mut current, ticket)?;
        active.phase = AttemptPhase::LoggingIn(Some(pending));
        // Install listener BEFORE opening the system browser. Do not send this URL to JS.
        app.opener()
            .open_url(flow.url.as_str(), None::<&str>)
            .map_err(|_| RestoreError::ServiceUnavailable)?;
    }
    let mut grant = state.gate.exchange(&client, flow).await?;
    {
        let mut current = state.lock()?;
        matching(&mut current, ticket)?;
    }
    // A newly authorized account isn't saved until its identity and list are validated.
    match provisional_get(&client, &grant, "identity", "me").await {
        Ok(bytes) => {
            let me: Identity =
                serde_json::from_slice(&bytes).map_err(|_| RestoreError::InvalidBackup)?;
            grant.accept_subject(me.sub)?;
        }
        Err(RestoreError::InsufficientScope) => {}
        Err(error) => return Err(error),
    }
    let entries =
        decode_entries(&provisional_get(&client, &grant, "gacha.read", "gacha/entries").await?)?;
    let passport = Passport {
        client,
        key: grant.key.clone(),
    };
    Ok(LoginResult {
        passport,
        entries,
        grant: Some(grant),
    })
}

pub(crate) fn handle_callback(app: &AppHandle, raw: &str) {
    if let Some(state) = app.try_state::<RestoreState>() {
        state.dispatch(raw);
    }
}

fn matching<'a>(
    current: &'a mut Option<Attempt>,
    ticket: &Arc<str>,
) -> Result<&'a mut Attempt, RestoreError> {
    current
        .as_mut()
        .filter(|a| Arc::ptr_eq(&a.id, ticket) && matches!(a.phase, AttemptPhase::LoggingIn(_)))
        .ok_or(RestoreError::Canceled)
}

impl RestoreState {
    fn finish_login(
        &self,
        ticket: &Arc<str>,
        result: Result<LoginResult, RestoreError>,
        save: impl FnOnce(&oauth::Grant) -> Result<(), RestoreError>,
    ) -> Result<Vec<BackupEntry>, RestoreError> {
        let mut current = self.lock()?;
        // A canceled or older attempt may not replace the saved account.
        let attempt = matching(&mut current, ticket)?;
        match result.and_then(|login| {
            if let Some(grant) = &login.grant {
                save(grant)?;
            }
            Ok(login)
        }) {
            Ok(login) => {
                attempt.phase = AttemptPhase::Active(Arc::new(login.passport));
                Ok(login.entries)
            }
            Err(error) => {
                *current = None;
                Err(error)
            }
        }
    }

    fn cancel(&self, id: &str) -> Result<(), RestoreError> {
        let mut current = self.lock()?;
        if current.as_ref().is_some_and(|a| &*a.id == id) {
            *current = None;
        }
        Ok(())
    }

    fn lock(&self) -> Result<MutexGuard<'_, Option<Attempt>>, RestoreError> {
        self.current.lock().map_err(|_| RestoreError::Canceled)
    }
    fn claim(&self, id: &str) -> Result<Arc<str>, RestoreError> {
        let mut current = self.lock()?;
        let a = current
            .as_mut()
            .filter(|a| &*a.id == id && matches!(a.phase, AttemptPhase::Ready))
            .ok_or(RestoreError::Canceled)?;
        a.phase = AttemptPhase::LoggingIn(None);
        Ok(a.id.clone())
    }
    fn dispatch(&self, raw: &str) {
        let Ok(mut current) = self.lock() else { return };
        let Some(Attempt {
            phase: AttemptPhase::LoggingIn(Some(pending)),
            ..
        }) = current.as_ref()
        else {
            return;
        };
        let Some(result) = pending.read_callback(raw) else {
            return;
        };
        if let Some(Attempt {
            phase: AttemptPhase::LoggingIn(slot),
            ..
        }) = current.as_mut()
            && let Some(pending) = slot.take()
        {
            let _ = pending.answer.send(result);
        }
    }
    fn passport(&self, id: &str) -> Result<Arc<Passport>, RestoreError> {
        let current = self.lock()?;
        if let Some(Attempt {
            id: aid,
            phase: AttemptPhase::Active(active),
        }) = current.as_ref()
            && &**aid == id
        {
            return Ok(active.clone());
        }
        Err(RestoreError::Canceled)
    }
    fn lock_passport(
        &self,
        passport: &Arc<Passport>,
    ) -> Result<MutexGuard<'_, Option<Attempt>>, RestoreError> {
        let current = self.lock()?;
        if let Some(Attempt {
            phase: AttemptPhase::Active(active),
            ..
        }) = current.as_ref()
            && Arc::ptr_eq(active, passport)
        {
            return Ok(current);
        }
        Err(RestoreError::Canceled)
    }
}

#[tauri::command]
pub async fn cancel_hutao_restore(
    state: State<'_, RestoreState>,
    attempt: String,
) -> Result<(), RestoreError> {
    state.cancel(&attempt)
}

#[tauri::command]
pub async fn restore_hutao_wishes(
    state: State<'_, RestoreState>,
    storage: State<'_, Storage>,
    attempt: String,
    uids: Vec<u64>,
    known: HashSet<u32>,
) -> Result<Vec<Restored>, RestoreError> {
    let selected: HashSet<_> = uids.iter().copied().collect();
    if uids.is_empty()
        || uids.len() > 100
        || selected.len() != uids.len()
        || uids
            .iter()
            .any(|&uid| !(100_000_000..=9_999_999_999).contains(&uid))
    {
        return Err(RestoreError::InvalidSelection);
    }
    let passport = state.passport(&attempt)?;
    // The selected backup may still write after its network requests complete.
    // Keep local deletion out until the restore is committed or stops.
    let _import = storage.begin_wish_import().await;
    let mut batches = Vec::with_capacity(uids.len());
    let mut remaining = MAX_RESTORE_RECORDS;
    for uid in uids {
        drop(state.lock_passport(&passport)?);
        if remaining == 0 {
            return Err(RestoreError::BackupTooLarge);
        }
        let wishes = passport.retrieve(&state, uid, remaining).await?;
        remaining -= wishes.len();
        batches.push((uid, wishes));
    }
    let imports = batches
        .iter()
        .map(|(uid, rows)| (*uid, rows.as_slice()))
        .collect::<Vec<_>>();

    // Fetch and validate every selected account before writing any wishes.
    // Holding the session lock during commit makes it mutually exclusive with cancel.
    let mut current = state.lock_passport(&passport)?;
    let counts = storage
        .with_db(|db| db.import_selection("HutaoCloud", now_ms(), &imports, &[], &[]))
        .map_err(|_| RestoreError::Storage)?
        .wishes;
    *current = None;
    drop(current);

    Ok(batches
        .into_iter()
        .zip(counts)
        .map(|((uid, rows), added)| Restored {
            uid,
            added,
            known: rows.len() - added,
            unknown_items: rows.iter().filter(|w| !known.contains(&w.item_id)).count(),
        })
        .collect())
}

impl Passport {
    async fn get(
        &self,
        state: &RestoreState,
        scope: &str,
        url: Url,
    ) -> Result<Vec<u8>, RestoreError> {
        let mut rejected = None;
        for _ in 0..2 {
            let token = state
                .gate
                .scoped_access(&self.client, &self.key, scope, rejected.as_deref())
                .await?;
            let response = send_get(&self.client, url.clone(), &token).await?;
            if response.status() == StatusCode::UNAUTHORIZED && rejected.is_none() {
                rejected = Some(token);
            } else {
                return read_get(response).await;
            }
        }
        Err(RestoreError::SessionExpired)
    }

    async fn entries(&self, state: &RestoreState) -> Result<Vec<BackupEntry>, RestoreError> {
        // The identity scope is optional. When granted, bind this credential to the stable subject.
        match self.get(state, "identity", endpoint("me")?).await {
            Ok(bytes) => {
                let me: Identity =
                    serde_json::from_slice(&bytes).map_err(|_| RestoreError::InvalidBackup)?;
                state.gate.bind_subject(&self.key, me.sub).await?;
            }
            Err(RestoreError::InsufficientScope) => {}
            Err(error) => return Err(error),
        }
        let bytes = self
            .get(state, "gacha.read", endpoint("gacha/entries")?)
            .await?;
        decode_entries(&bytes)
    }

    async fn retrieve(
        self: &Arc<Self>,
        state: &RestoreState,
        uid: u64,
        remaining: usize,
    ) -> Result<Vec<Wish>, RestoreError> {
        let base = endpoint(&format!("gacha/records/{uid}"))?;
        let mut before: Option<String> = None;
        let mut rows = Vec::new();
        loop {
            drop(state.lock_passport(self)?);
            let mut url = base.clone();
            if let Some(cursor) = &before {
                url.query_pairs_mut().append_pair("beforeId", cursor);
            }
            let bytes = self.get(state, "gacha.read", url).await?;
            let page = parse_page(&bytes, before.as_deref(), remaining - rows.len())?;
            rows.extend(page.0);
            if page.1.is_none() {
                break;
            }
            if rows.len() >= remaining {
                return Err(RestoreError::BackupTooLarge);
            }
            before = page.1;
        }
        if rows.is_empty() {
            return Err(RestoreError::InvalidSelection);
        }
        Ok(rows)
    }
}

async fn send_get(client: &Client, url: Url, bearer: &str) -> Result<Response, RestoreError> {
    client
        .get(url)
        .bearer_auth(bearer)
        .send()
        .await
        .map_err(|_| RestoreError::ServiceUnavailable)
}

async fn read_get(response: Response) -> Result<Vec<u8>, RestoreError> {
    match response.status() {
        StatusCode::UNAUTHORIZED => Err(RestoreError::SessionExpired),
        StatusCode::FORBIDDEN => Err(RestoreError::InsufficientScope),
        StatusCode::NOT_FOUND => Err(RestoreError::InvalidSelection),
        StatusCode::TOO_MANY_REQUESTS => Err(RestoreError::RateLimited),
        status if status.is_success() => bounded(response, MAX_RESPONSE_BYTES).await,
        _ => Err(RestoreError::ServiceUnavailable),
    }
}

async fn provisional_get(
    client: &Client,
    grant: &oauth::Grant,
    scope: &str,
    relative: &str,
) -> Result<Vec<u8>, RestoreError> {
    // Provisional grants are fresh. If rejected, don't refresh or alter the saved account.
    read_get(send_get(client, endpoint(relative)?, grant.bearer(scope)?).await?).await
}

fn decode_entries(bytes: &[u8]) -> Result<Vec<BackupEntry>, RestoreError> {
    let entries: Vec<CloudEntry> =
        serde_json::from_slice(bytes).map_err(|_| RestoreError::InvalidBackup)?;
    entries
        .into_iter()
        .filter(|entry| !entry.excluded)
        .map(|entry| {
            let uid = parse_uid(&entry.uid).ok_or(RestoreError::InvalidBackup)?;
            Ok(BackupEntry {
                uid,
                item_count: entry.item_count,
            })
        })
        .collect()
}

fn endpoint(relative: &str) -> Result<Url, RestoreError> {
    Url::parse(&format!("{BASE}/{relative}")).map_err(|_| RestoreError::ServiceUnavailable)
}

async fn bounded(mut response: Response, limit: usize) -> Result<Vec<u8>, RestoreError> {
    if response.content_length().is_some_and(|n| n > limit as u64) {
        return Err(RestoreError::BackupTooLarge);
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| RestoreError::ServiceUnavailable)?
    {
        if chunk.len() > limit - bytes.len() {
            return Err(RestoreError::BackupTooLarge);
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CloudPage {
    items: Vec<CloudWish>,
    next_before_id: Option<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CloudWish {
    id: String,
    gacha_type: u32,
    query_type: u32,
    item_id: u32,
    time: String,
}

fn parse_uid(uid: &str) -> Option<u64> {
    let number = decimal_id(uid)?;
    (100_000_000..=9_999_999_999)
        .contains(&number)
        .then_some(number)
}

fn decimal_id(id: &str) -> Option<u64> {
    if id.starts_with('0') || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let id = id.parse::<i64>().ok()?;
    (id > 0).then_some(id as u64)
}

fn parse_page(
    bytes: &[u8],
    before: Option<&str>,
    remaining: usize,
) -> Result<(Vec<Wish>, Option<String>), RestoreError> {
    let invalid = RestoreError::InvalidBackup;
    let page: CloudPage = serde_json::from_slice(bytes).map_err(|_| invalid)?;
    if page.items.len() > 1000 || page.items.len() > remaining {
        return Err(RestoreError::BackupTooLarge);
    }
    let mut last = before.map(|id| decimal_id(id).ok_or(invalid)).transpose()?;
    let mut rows = Vec::with_capacity(page.items.len());
    for item in page.items {
        let id = decimal_id(&item.id).ok_or(invalid)?;
        if last.is_some_and(|v| id >= v)
            || item.item_id == 0
            || !GACHA_TYPES.contains(&item.gacha_type)
            || item.query_type
                != if item.gacha_type == 400 {
                    301
                } else {
                    item.gacha_type
                }
        {
            return Err(invalid);
        }
        last = Some(id);
        let time = DateTime::parse_from_rfc3339(&item.time)
            .map_err(|_| invalid)?
            .timestamp_millis();
        rows.push(Wish {
            id,
            gacha_type: item.gacha_type,
            item_id: item.item_id,
            name: String::new(),
            item_type: String::new(),
            time,
        });
    }
    if let Some(cursor) = &page.next_before_id
        && (rows.is_empty() || decimal_id(cursor).is_none() || decimal_id(cursor) != last)
    {
        return Err(invalid);
    }
    Ok((rows, page.next_before_id))
}

#[cfg(test)]
mod tests;
