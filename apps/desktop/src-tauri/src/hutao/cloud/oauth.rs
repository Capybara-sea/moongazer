// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

//! Native public client. No password, verifier, callback, or bearer credential crosses IPC.
use std::time::{Duration, Instant};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use reqwest::{
    Client, StatusCode, Url,
    header::{CONTENT_TYPE, RETRY_AFTER},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::{Mutex as AsyncMutex, oneshot};
use url::form_urlencoded;

use super::{RestoreError, bounded, vault};
use crate::wishes::now_ms;

pub(super) const BASE: &str = "https://homa.snapgenshin.cn/api/desktop-auth";
const CLIENT_ID: &str = "84ff4aed-58ec-4d87-aa0f-cbc629709cb0";
const CALLBACK: &str = "moongazer://oauth/hutao/callback";
const SCOPES: &str = "identity gacha.read";
const TOKEN_LIMIT: usize = 16 * 1024;
type AuthReply = Result<String, RestoreError>;

fn random_value() -> Result<String, RestoreError> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| RestoreError::ServiceUnavailable)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

pub(super) struct Pending {
    nonce: String,
    pub(super) answer: oneshot::Sender<AuthReply>,
}

pub(super) struct BrowserLogin {
    pub(super) url: Url,
    verifier: String,
    pub(super) receiver: oneshot::Receiver<AuthReply>,
}

pub(super) fn start() -> Result<(Pending, BrowserLogin), RestoreError> {
    let nonce = random_value()?;
    let verifier = random_value()?;
    let mut url =
        Url::parse(&format!("{BASE}/authorize")).map_err(|_| RestoreError::ServiceUnavailable)?;
    url.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("client_id", CLIENT_ID),
        ("redirect_uri", CALLBACK),
        ("scope", SCOPES),
        ("state", &nonce),
        ("code_challenge_method", "S256"),
        ("code_challenge", &challenge(&verifier)),
    ]);
    let (answer, receiver) = oneshot::channel();
    Ok((
        Pending { nonce, answer },
        BrowserLogin {
            url,
            verifier,
            receiver,
        },
    ))
}

impl Pending {
    /// Unmatched and malformed callbacks must leave the real pending operation intact.
    pub(super) fn read_callback(&self, raw: &str) -> Option<AuthReply> {
        if raw.len() > 8192
            || raw.contains('#')
            || raw.bytes().any(|c| c.is_ascii_control())
            || raw.split_once('?')?.0 != CALLBACK
        {
            return None;
        }
        let parsed = Url::parse(raw).ok()?;
        let (mut state, mut code, mut error) = (None, None, None);
        for (key, value) in parsed.query_pairs() {
            let field = match key.as_ref() {
                "state" => &mut state,
                "code" => &mut code,
                "error" => &mut error,
                _ => continue,
            };
            if value.is_empty() || field.replace(value.into_owned()).is_some() {
                return None;
            }
        }
        if state.as_deref()? != self.nonce {
            return None;
        }
        match (code, error.as_deref()) {
            (Some(code), None) if code.len() <= 2048 => Some(Ok(code)),
            (None, Some("access_denied")) => Some(Err(RestoreError::AccessDenied)),
            (None, Some(_)) => Some(Err(RestoreError::ServiceUnavailable)),
            _ => None,
        }
    }
}

// No Debug derivations for any type containing credentials.
#[derive(Deserialize, Serialize)]
#[cfg_attr(test, derive(Clone))]
pub(super) struct Grant {
    pub(super) key: String,
    subject: Option<String>,
    access: String,
    refresh: String,
    expires_ms: i64,
    #[serde(default)]
    retry_after_ms: i64,
    scope: String,
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: String,
    token_type: String,
    expires_in: u32,
    #[serde(default, deserialize_with = "present_scope")]
    scope: Option<String>,
}

fn present_scope<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<String>, D::Error> {
    String::deserialize(deserializer).map(Some)
}

impl Grant {
    fn from_tokens(
        key: String,
        reply: Tokens,
        unchanged_scope: &str,
    ) -> Result<Self, RestoreError> {
        if !reply.token_type.eq_ignore_ascii_case("Bearer")
            || reply.expires_in == 0
            || reply.access_token.is_empty()
            || reply.refresh_token.is_empty()
        {
            return Err(RestoreError::SessionExpired);
        }
        Ok(Self {
            key,
            subject: None,
            retry_after_ms: 0,
            access: reply.access_token,
            refresh: reply.refresh_token,
            expires_ms: now_ms().saturating_add(i64::from(reply.expires_in.min(600)) * 1000),
            // OAuth may omit an unchanged scope. An explicit narrower scope remains authoritative.
            scope: reply.scope.unwrap_or_else(|| unchanged_scope.to_owned()),
        })
    }

    fn allows(&self, scope: &str) -> bool {
        self.scope.split_ascii_whitespace().any(|s| s == scope)
    }

    pub(super) fn bearer(&self, scope: &str) -> Result<&str, RestoreError> {
        if self.allows(scope) {
            Ok(&self.access)
        } else {
            Err(RestoreError::InsufficientScope)
        }
    }

    pub(super) fn accept_subject(&mut self, subject: String) -> Result<bool, RestoreError> {
        if subject.is_empty()
            || subject.len() > 256
            || self.subject.as_ref().is_some_and(|s| s != &subject)
        {
            return Err(RestoreError::SessionExpired);
        }
        if self.subject.is_some() {
            return Ok(false);
        }
        self.subject = Some(subject);
        Ok(true)
    }
}

#[derive(Default)]
pub(super) struct TokenGate(AsyncMutex<Option<Instant>>);

fn form(params: &[(&str, &str)]) -> String {
    form_urlencoded::Serializer::new(String::new())
        .extend_pairs(params.iter().copied())
        .finish()
}

fn cooldown(deadline: Option<Instant>) -> Result<(), RestoreError> {
    if deadline.is_some_and(|t| t > Instant::now()) {
        Err(RestoreError::RateLimited)
    } else {
        Ok(())
    }
}

const TOKEN_ENDPOINT: &str = "https://homa.snapgenshin.cn/api/desktop-auth/token";

enum TokenFailure {
    BeforeSend,
    RateLimited,
    Uncertain,
    Rejected,
    ServiceUnavailable,
}

impl From<TokenFailure> for RestoreError {
    fn from(error: TokenFailure) -> Self {
        match error {
            TokenFailure::BeforeSend | TokenFailure::ServiceUnavailable => Self::ServiceUnavailable,
            TokenFailure::RateLimited => Self::RateLimited,
            TokenFailure::Uncertain | TokenFailure::Rejected => Self::SessionExpired,
        }
    }
}

async fn token(
    client: &Client,
    body: String,
    retry_at: &mut Option<Instant>,
) -> Result<Tokens, TokenFailure> {
    cooldown(*retry_at).map_err(|_| TokenFailure::RateLimited)?;
    // No automatic HTTP retries or redirects: a timeout can mean the grant was consumed.
    let response = client
        .post(TOKEN_ENDPOINT)
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|error| {
            if error.is_connect() {
                TokenFailure::BeforeSend
            } else {
                TokenFailure::Uncertain
            }
        })?;
    match response.status() {
        StatusCode::TOO_MANY_REQUESTS => {
            let seconds = response
                .headers()
                .get(RETRY_AFTER)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(60);
            *retry_at = Instant::now().checked_add(Duration::from_secs(u64::from(seconds)));
            Err(TokenFailure::RateLimited)
        }
        status if status.is_success() => {
            let bytes = bounded(response, TOKEN_LIMIT)
                .await
                .map_err(|_| TokenFailure::Uncertain)?;
            serde_json::from_slice(&bytes).map_err(|_| TokenFailure::Uncertain)
        }
        StatusCode::BAD_REQUEST | StatusCode::UNAUTHORIZED => Err(TokenFailure::Rejected),
        _ => Err(TokenFailure::ServiceUnavailable),
    }
}

// Kept private: only Windows Credential Manager and the production HTTPS endpoint are used outside tests.
trait CredentialStore {
    fn load(&self) -> Result<Option<Grant>, RestoreError>;
    fn save(&self, grant: &Grant) -> Result<(), RestoreError>;
    fn remove(&self) -> Result<(), RestoreError>;
}
struct SystemStore;
impl CredentialStore for SystemStore {
    fn load(&self) -> Result<Option<Grant>, RestoreError> {
        vault::load()
    }
    fn save(&self, grant: &Grant) -> Result<(), RestoreError> {
        vault::save(grant)
    }
    fn remove(&self) -> Result<(), RestoreError> {
        vault::remove()
    }
}

impl TokenGate {
    pub(super) async fn saved_key(&self) -> Result<Option<String>, RestoreError> {
        let _guard = self.0.lock().await;
        Ok(vault::load()?.map(|g| g.key))
    }

    pub(super) async fn bind_subject(
        &self,
        key: &str,
        subject: String,
    ) -> Result<(), RestoreError> {
        let _guard = self.0.lock().await;
        let mut grant = vault::load()?
            .filter(|g| g.key == key)
            .ok_or(RestoreError::SessionExpired)?;
        match grant.accept_subject(subject) {
            Ok(true) => vault::save(&grant),
            Ok(false) => Ok(()),
            Err(error) => {
                vault::remove()?;
                Err(error)
            }
        }
    }

    pub(super) async fn finish<T>(
        &self,
        finish: impl FnOnce() -> Result<T, RestoreError>,
    ) -> Result<T, RestoreError> {
        let _guard = self.0.lock().await;
        finish()
    }

    pub(super) async fn exchange(
        &self,
        client: &Client,
        flow: BrowserLogin,
    ) -> Result<Grant, RestoreError> {
        let code = tokio::time::timeout(Duration::from_secs(600), flow.receiver)
            .await
            .map_err(|_| RestoreError::Canceled)?
            .map_err(|_| RestoreError::Canceled)??;
        let mut guard = self.0.lock().await;
        let body = form(&[
            ("grant_type", "authorization_code"),
            ("client_id", CLIENT_ID),
            ("redirect_uri", CALLBACK),
            ("code", &code),
            ("code_verifier", &flow.verifier),
        ]);
        let reply = token(client, body, &mut guard).await?;
        let grant = Grant::from_tokens(random_value()?, reply, SCOPES)?;
        if !grant.allows("gacha.read") {
            return Err(RestoreError::InsufficientScope);
        }
        Ok(grant)
    }

    pub(super) async fn scoped_access(
        &self,
        client: &Client,
        key: &str,
        scope: &str,
        rejected: Option<&str>,
    ) -> Result<String, RestoreError> {
        self.scoped_access_with(key, scope, rejected, &SystemStore, async |body, retry| {
            token(client, body, retry).await
        })
        .await
    }

    async fn scoped_access_with(
        &self,
        key: &str,
        scope: &str,
        rejected: Option<&str>,
        store: &impl CredentialStore,
        exchange: impl AsyncFnOnce(String, &mut Option<Instant>) -> Result<Tokens, TokenFailure>,
    ) -> Result<String, RestoreError> {
        // Serializes read/consume/replace across all requests, including simultaneous 401s.
        let mut guard = self.0.lock().await;
        let mut grant = store
            .load()?
            .filter(|g| g.key == key)
            .ok_or(RestoreError::SessionExpired)?;
        if !grant.allows(scope) {
            return Err(RestoreError::InsufficientScope);
        }
        if grant.expires_ms <= now_ms().saturating_add(30_000)
            || rejected == Some(grant.access.as_str())
        {
            cooldown(*guard)?;
            if grant.retry_after_ms > now_ms() {
                return Err(RestoreError::RateLimited);
            }
            let body = form(&[
                ("grant_type", "refresh_token"),
                ("client_id", CLIENT_ID),
                ("refresh_token", &grant.refresh),
            ]);
            // Delete BEFORE sending. A crash or uncertain network outcome must not replay a rotated refresh token.
            store.remove()?;
            let reply = match exchange(body, &mut guard).await {
                Ok(reply) => reply,
                Err(TokenFailure::BeforeSend) => {
                    // A connection could not be established; no refresh was submitted.
                    store.save(&grant)?;
                    return Err(RestoreError::ServiceUnavailable);
                }
                Err(TokenFailure::RateLimited) => {
                    // The endpoint rejects 429 before rotation. Honor Retry-After.
                    let remaining_ms = guard.as_ref().map_or(0, |t| {
                        t.saturating_duration_since(Instant::now()).as_millis()
                    });
                    grant.retry_after_ms =
                        now_ms().saturating_add(i64::try_from(remaining_ms).unwrap_or(i64::MAX));
                    store.save(&grant)?;
                    return Err(RestoreError::RateLimited);
                }
                // A response can be lost after a successful rotation, including behind a proxy
                // returning 5xx. Do not restore a token the server might already have consumed.
                Err(_) => return Err(RestoreError::SessionExpired),
            };
            let subject = grant.subject.take();
            grant = Grant::from_tokens(grant.key, reply, &grant.scope)?;
            grant.subject = subject;
            store.save(&grant)?;
            if !grant.allows(scope) {
                return Err(RestoreError::InsufficientScope);
            }
        }
        Ok(grant.access)
    }
}

#[cfg(test)]
#[path = "oauth_tests.rs"]
mod tests;
