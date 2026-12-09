// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! A short-lived Passport session to restore only the wishes a user selects.

use std::collections::HashSet;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use chrono::DateTime;
use reqwest::{Client, RequestBuilder, StatusCode, header::CONTENT_TYPE, redirect::Policy};
use rsa::pkcs8::DecodePublicKey;
use rsa::rand_core::{OsRng, RngCore};
use rsa::{Oaep, RsaPublicKey};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sha1::Sha1;
use storage::Wish;
use tauri::State;

use crate::snapshots::Storage;
use crate::wishes::{GACHA_TYPES, now_ms};

const HOMA: &str = "https://homa.snapgenshin.com";
const LOGIN_FAILED: i32 = 514_002;
const MAX_BACKUP_BYTES: usize = 32 * 1024 * 1024;
const MAX_RESTORE_RECORDS: usize = 250_000;
const MAX_PASSPORT_BYTES: usize = 1024 * 1024;
// The public RSA key used by Snap Hutao's Passport v2 client, as DER in Base64.
const PASSPORT_KEY: &str = concat!(
    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA5W2SEyZSlP2zBI1Sn8Gd",
    "TwbZoXlUGNKyoVrY8SVYu9GMefdGZCrUQNkCG/Np8pWPmSSEFGd5oeug/oIMtCZQ",
    "NOn0drlR+pul/XZ1KQhKmj/arWjN1XNok2qXF7uxhqD0JyNT/Fxy6QvzqIpBsM9S",
    "7ajm8/BOGlPG1SInDPaqTdTRTT30AuN+IhWEEFwT3Ctv1SmDupHs2Oan5qM7Y3uw",
    "b6K1rbnk5YokiV2FzHajGUymmSKXqtG1USZzwPqImpYb4Z0M/StPFWdsKqexBqMM",
    "mkXckI5O98GdlszEmQ0Ejv5Fx9fR2rXRwM76S4iZTfabYpiMbb4bM42mHMauupj6",
    "9QIDAQAB",
);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RestoreError {
    InvalidCredentials,
    SessionExpired,
    ServiceUnavailable,
    InvalidSelection,
    InvalidBackup,
    BackupTooLarge,
    Canceled,
    Storage,
}

#[derive(Default)]
pub struct RestoreState(Mutex<Option<Attempt>>);

struct Attempt {
    id: Arc<str>,
    phase: AttemptPhase,
}

enum AttemptPhase {
    Ready,
    LoggingIn,
    Active(Arc<Passport>),
}

impl Attempt {
    fn into_passport(self) -> Option<Arc<Passport>> {
        match self.phase {
            AttemptPhase::Active(passport) => Some(passport),
            _ => None,
        }
    }
}

struct Passport {
    client: Client,
    access_token: String,
    encrypted_device_id: String,
}

#[derive(Deserialize)]
struct Envelope<T> {
    retcode: i32,
    data: Option<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct LoginData {
    access_token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CloudEntry {
    uid: String,
    item_count: usize,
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

// Only a reserved attempt can start a login.
#[tauri::command]
pub async fn begin_hutao_restore(
    state: State<'_, RestoreState>,
    attempt: String,
) -> Result<(), RestoreError> {
    revoke(state.begin(attempt)?.and_then(Attempt::into_passport));
    Ok(())
}

#[tauri::command]
pub async fn login_hutao_restore(
    state: State<'_, RestoreState>,
    attempt: String,
    email: String,
    password: String,
) -> Result<Vec<BackupEntry>, RestoreError> {
    let ticket = state.claim(&attempt)?;
    let login = async { Passport::login(Passport::login_request(email, password)?).await };
    let passport = match login.await {
        Ok(passport) => Arc::new(passport),
        Err(error) => {
            state.finish_login(&ticket, None)?;
            return Err(error);
        }
    };
    let entries = passport.entries().await;
    let retain = matches!(&entries, Ok(entries) if !entries.is_empty());
    let finished = state.finish_login(&ticket, retain.then(|| passport.clone()));
    if !retain || finished.is_err() {
        revoke(Some(passport));
    }
    finished?;
    entries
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
        let wishes = passport.retrieve(uid, remaining).await?;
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
    revoke(Some(passport));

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

#[tauri::command]
pub async fn cancel_hutao_restore(
    state: State<'_, RestoreState>,
    attempt: String,
) -> Result<(), RestoreError> {
    revoke(state.take(&attempt)?.and_then(Attempt::into_passport));
    Ok(())
}

impl RestoreState {
    fn begin(&self, id: String) -> Result<Option<Attempt>, RestoreError> {
        let mut current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
        if current.as_ref().is_some_and(|active| *active.id == id) {
            return Err(RestoreError::Canceled);
        }
        Ok(current.replace(Attempt {
            id: Arc::from(id),
            phase: AttemptPhase::Ready,
        }))
    }

    fn claim(&self, id: &str) -> Result<Arc<str>, RestoreError> {
        let mut current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
        let active = current
            .as_mut()
            .filter(|active| &*active.id == id && matches!(active.phase, AttemptPhase::Ready))
            .ok_or(RestoreError::Canceled)?;
        active.phase = AttemptPhase::LoggingIn;
        Ok(active.id.clone())
    }

    fn finish_login(
        &self,
        ticket: &Arc<str>,
        passport: Option<Arc<Passport>>,
    ) -> Result<(), RestoreError> {
        let mut current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
        let active = current
            .as_mut()
            .filter(|active| {
                Arc::ptr_eq(&active.id, ticket) && matches!(active.phase, AttemptPhase::LoggingIn)
            })
            .ok_or(RestoreError::Canceled)?;
        if let Some(passport) = passport {
            active.phase = AttemptPhase::Active(passport);
        } else {
            *current = None;
        }
        Ok(())
    }

    fn passport(&self, id: &str) -> Result<Arc<Passport>, RestoreError> {
        let current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
        if let Some(Attempt {
            id: active_id,
            phase: AttemptPhase::Active(passport),
        }) = current.as_ref()
            && &**active_id == id
        {
            return Ok(passport.clone());
        }
        Err(RestoreError::Canceled)
    }

    fn lock_passport(
        &self,
        passport: &Arc<Passport>,
    ) -> Result<MutexGuard<'_, Option<Attempt>>, RestoreError> {
        let current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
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

    fn take(&self, id: &str) -> Result<Option<Attempt>, RestoreError> {
        let mut current = self.0.lock().map_err(|_| RestoreError::Canceled)?;
        if current.as_ref().is_some_and(|attempt| &*attempt.id == id) {
            return Ok(current.take());
        }
        Ok(None)
    }
}

fn revoke(passport: Option<Arc<Passport>>) {
    if let Some(passport) = passport {
        tauri::async_runtime::spawn(async move {
            for _ in 0..2 {
                let request = passport
                    .client
                    .post(format!("{HOMA}/Passport/v2/RevokeToken"))
                    .bearer_auth(&passport.access_token)
                    .timeout(Duration::from_secs(5));
                let body = json!({ "DeviceId": passport.encrypted_device_id });
                if let Ok((status, bytes)) =
                    response(post_json(request, body), MAX_PASSPORT_BYTES).await
                {
                    if revocation_succeeded(status, &bytes) {
                        return;
                    }
                    if status == StatusCode::UNAUTHORIZED || status == StatusCode::FORBIDDEN {
                        break;
                    }
                }
            }
            tracing::warn!("could not revoke the Hutao Passport refresh token");
        });
    }
}

fn revocation_succeeded(status: StatusCode, bytes: &[u8]) -> bool {
    status.is_success()
        && serde_json::from_slice::<Envelope<Value>>(bytes)
            .is_ok_and(|envelope| envelope.retcode == 0)
}

struct LoginRequest {
    client: Client,
    device_id: String,
    encrypted_device_id: String,
    credentials: Value,
}

impl Passport {
    fn login_request(email: String, password: String) -> Result<LoginRequest, RestoreError> {
        let key = STANDARD
            .decode(PASSPORT_KEY)
            .map_err(|_| RestoreError::ServiceUnavailable)?;
        let key = RsaPublicKey::from_public_key_der(&key)
            .map_err(|_| RestoreError::ServiceUnavailable)?;
        Self::login_request_with_key(&key, &email, password)
    }

    fn login_request_with_key(
        key: &RsaPublicKey,
        email: &str,
        password: String,
    ) -> Result<LoginRequest, RestoreError> {
        let email = email.trim();
        if email.is_empty() || password.is_empty() {
            return Err(RestoreError::InvalidCredentials);
        }
        let encrypt = |text: &str| {
            key.encrypt(&mut OsRng, Oaep::new::<Sha1>(), text.as_bytes())
                .map(|bytes| STANDARD.encode(bytes))
                .map_err(|_| RestoreError::InvalidCredentials)
        };
        let credentials = json!({ "UserName": encrypt(email)?, "Password": encrypt(&password)? });
        drop(password);
        let mut random = [0; 16];
        OsRng
            .try_fill_bytes(&mut random)
            .map_err(|_| RestoreError::ServiceUnavailable)?;
        let device_id = URL_SAFE_NO_PAD.encode(random);
        let encrypted_device_id = encrypt(&device_id)?;
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = Client::builder()
            .user_agent(crate::user_agent::moongazer())
            .https_only(true)
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| RestoreError::ServiceUnavailable)?;
        Ok(LoginRequest {
            client,
            device_id,
            encrypted_device_id,
            credentials,
        })
    }

    async fn login(login: LoginRequest) -> Result<Self, RestoreError> {
        let request = login
            .client
            .post(format!("{HOMA}/Passport/v2/Login"))
            .header("x-hutao-device-id", login.device_id)
            .header("x-hutao-device-name", "Moongazer");
        let (status, bytes) =
            response(post_json(request, login.credentials), MAX_PASSPORT_BYTES).await?;
        let data: LoginData = read_envelope(status, &bytes, RestoreError::InvalidCredentials)?;
        if data.access_token.is_empty() {
            return Err(RestoreError::ServiceUnavailable);
        }
        Ok(Self {
            client: login.client,
            access_token: data.access_token,
            encrypted_device_id: login.encrypted_device_id,
        })
    }

    async fn entries(&self) -> Result<Vec<BackupEntry>, RestoreError> {
        let request = self
            .client
            .get(format!("{HOMA}/GachaLog/Entries"))
            .bearer_auth(&self.access_token);
        let (status, bytes) = response(request, MAX_PASSPORT_BYTES).await?;
        let entries: Vec<CloudEntry> = read_envelope(status, &bytes, RestoreError::SessionExpired)?;
        entries
            .into_iter()
            .map(|entry| {
                let uid = parse_uid(&entry.uid).ok_or(RestoreError::InvalidBackup)?;
                Ok(BackupEntry {
                    uid,
                    item_count: entry.item_count,
                })
            })
            .collect()
    }

    async fn retrieve(&self, uid: u64, remaining: usize) -> Result<Vec<Wish>, RestoreError> {
        let request = self
            .client
            .post(format!("{HOMA}/GachaLog/Retrieve"))
            .bearer_auth(&self.access_token)
            .timeout(Duration::from_secs(120));
        // Zero requests every record in a query pool. Both character banners
        // use pool 301, with the original banner type preserved in each record.
        let body = json!({
            "Uid": uid.to_string(),
            "EndIds": { "100": 0, "200": 0, "301": 0, "302": 0, "500": 0 },
        });
        let (status, bytes) = response(post_json(request, body), MAX_BACKUP_BYTES).await?;
        parse_wishes(status, &bytes, remaining)
    }
}

fn post_json(request: RequestBuilder, body: Value) -> RequestBuilder {
    request
        .header(CONTENT_TYPE, "application/json")
        .body(body.to_string())
}

async fn response(
    request: RequestBuilder,
    limit: usize,
) -> Result<(StatusCode, Vec<u8>), RestoreError> {
    let mut response = request
        .send()
        .await
        .map_err(|_| RestoreError::ServiceUnavailable)?;
    let status = response.status();
    let mut bytes = Vec::new();
    if !status.is_success() {
        return Ok((status, bytes));
    }
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err(RestoreError::BackupTooLarge);
    }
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
    Ok((status, bytes))
}

fn read_envelope<T: DeserializeOwned>(
    status: StatusCode,
    bytes: &[u8],
    login_error: RestoreError,
) -> Result<T, RestoreError> {
    if status == StatusCode::UNAUTHORIZED {
        return Err(login_error);
    }
    if !status.is_success() {
        return Err(RestoreError::ServiceUnavailable);
    }
    let envelope: Envelope<T> =
        serde_json::from_slice(bytes).map_err(|_| RestoreError::ServiceUnavailable)?;
    match envelope.retcode {
        0 => envelope.data.ok_or(RestoreError::ServiceUnavailable),
        LOGIN_FAILED => Err(login_error),
        _ => Err(RestoreError::ServiceUnavailable),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct CloudWish {
    id: String,
    gacha_type: u32,
    item_id: u32,
    time: String,
}

fn parse_uid(uid: &str) -> Option<u64> {
    let number = uid.parse().ok()?;
    if !(100_000_000..=9_999_999_999).contains(&number)
        || uid.starts_with('0')
        || !uid.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    Some(number)
}

fn parse_wishes(
    status: StatusCode,
    bytes: &[u8],
    remaining: usize,
) -> Result<Vec<Wish>, RestoreError> {
    let entries: Vec<CloudWish> = read_envelope(status, bytes, RestoreError::SessionExpired)?;
    if entries.is_empty() {
        return Err(RestoreError::InvalidSelection);
    }
    if entries.len() > remaining {
        return Err(RestoreError::BackupTooLarge);
    }
    let invalid = RestoreError::InvalidBackup;
    entries
        .into_iter()
        .map(|entry| {
            let id = entry.id.parse::<i64>().map_err(|_| invalid)?;
            if id <= 0 || entry.item_id == 0 || !GACHA_TYPES.contains(&entry.gacha_type) {
                return Err(invalid);
            }
            let time = DateTime::parse_from_rfc3339(&entry.time)
                .map_err(|_| invalid)?
                .timestamp_millis();
            Ok(Wish {
                id: id as u64,
                gacha_type: entry.gacha_type,
                item_id: entry.item_id,
                name: String::new(),
                item_type: String::new(),
                time,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests;
