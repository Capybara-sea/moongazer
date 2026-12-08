// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

#![allow(clippy::unwrap_used, reason = "test fixtures")]
use super::*;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering},
};

#[test]
fn pkce_matches_rfc7636_and_draws_independent_secrets() {
    assert_eq!(
        challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
        "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
    let (first, flow) = start().unwrap();
    let (second, other) = start().unwrap();
    assert_eq!(URL_SAFE_NO_PAD.decode(&first.nonce).unwrap().len(), 32);
    assert_eq!(URL_SAFE_NO_PAD.decode(&flow.verifier).unwrap().len(), 32);
    assert_ne!(first.nonce, flow.verifier);
    assert_ne!(first.nonce, second.nonce);
    assert_ne!(flow.verifier, other.verifier);
    assert!(
        flow.url
            .query_pairs()
            .any(|(k, v)| k == "code_challenge" && v == challenge(&flow.verifier))
    );
}

struct Memory(Mutex<Option<Grant>>);
impl CredentialStore for Memory {
    fn load(&self) -> Result<Option<Grant>, RestoreError> {
        Ok(self.0.lock().unwrap().clone())
    }
    fn save(&self, grant: &Grant) -> Result<(), RestoreError> {
        *self.0.lock().unwrap() = Some(grant.clone());
        Ok(())
    }
    fn remove(&self) -> Result<(), RestoreError> {
        *self.0.lock().unwrap() = None;
        Ok(())
    }
}

fn expired() -> Arc<Memory> {
    Arc::new(Memory(Mutex::new(Some(Grant {
        key: "k".into(),
        subject: Some("test-sub".into()),
        access: "old".into(),
        refresh: "r1".into(),
        expires_ms: 0,
        retry_after_ms: 0,
        scope: "identity gacha.read".into(),
    }))))
}

// Exercise the production serialized refresh path with synthetic responses, not a real server or credentials.
#[test]
fn simultaneous_refreshes_only_rotate_once_and_preserve_subject() {
    let store = expired();
    let gate = Arc::new(TokenGate::default());
    let calls = Arc::new(AtomicUsize::new(0));
    let (first, second) = tauri::async_runtime::block_on(async {
        let enter = async |gate: Arc<TokenGate>, store: Arc<Memory>, calls: Arc<AtomicUsize>| {
            gate.scoped_access_with("k", "gacha.read", Some("old"), &*store, async |body, _| {
                assert_eq!(calls.fetch_add(1, Ordering::SeqCst), 0);
                assert!(body.ends_with("refresh_token=r1"));
                assert!(store.load().unwrap().is_none(), "old credential must be consumed before transmission");
                // Yield with the lock held, as a real HTTP exchange would.
                tokio::time::sleep(Duration::from_millis(10)).await;
                Ok(serde_json::from_str(r#"{"access_token":"new","refresh_token":"r2","token_type":"Bearer","expires_in":600,"scope":"identity gacha.read"}"#).unwrap())
            }).await
        };
        let first = tauri::async_runtime::spawn(enter(gate.clone(), store.clone(), calls.clone()));
        let second = enter(gate.clone(), store.clone(), calls.clone()).await;
        (first.await.unwrap(), second)
    });
    assert_eq!(first.unwrap(), "new");
    assert_eq!(second.unwrap(), "new");
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    let grant = store.load().unwrap().unwrap();
    assert_eq!(grant.refresh, "r2");
    assert_eq!(grant.subject.as_deref(), Some("test-sub"));
}

#[test]
fn ambiguous_rotation_requires_reauthorization_but_definite_429_keeps_the_grant() {
    for (error, expected, retains) in [
        (TokenFailure::Uncertain, RestoreError::SessionExpired, false),
        (
            TokenFailure::ServiceUnavailable,
            RestoreError::SessionExpired,
            false,
        ),
        (TokenFailure::RateLimited, RestoreError::RateLimited, true),
        (
            TokenFailure::BeforeSend,
            RestoreError::ServiceUnavailable,
            true,
        ),
    ] {
        let store = expired();
        let gate = TokenGate::default();
        let result = tauri::async_runtime::block_on(gate.scoped_access_with(
            "k",
            "identity",
            None,
            &*store,
            async |body, retry| {
                assert!(body.ends_with("refresh_token=r1"));
                assert!(store.load().unwrap().is_none());
                if matches!(error, TokenFailure::RateLimited) {
                    *retry = Instant::now().checked_add(Duration::from_secs(60));
                }
                Err(error)
            },
        ));
        assert_eq!(result.unwrap_err(), expected);
        let saved = store.load().unwrap();
        assert_eq!(saved.is_some(), retains);
        if let Some(grant) = saved {
            assert_eq!(grant.refresh, "r1");
            if expected == RestoreError::RateLimited {
                assert!(grant.retry_after_ms > now_ms());
                // Even a fresh process must not replay a rotation before Retry-After.
                let retry =
                    tauri::async_runtime::block_on(TokenGate::default().scoped_access_with(
                        "k",
                        "identity",
                        None,
                        &*store,
                        async |_, _| panic!("retried before Retry-After"),
                    ));
                assert_eq!(retry.unwrap_err(), RestoreError::RateLimited);
            }
        }
    }
}

#[test]
fn omitted_scope_preserves_requested_or_existing_permissions_but_explicit_scope_wins() {
    let reply =
        r#"{"access_token":"new","refresh_token":"r2","token_type":"Bearer","expires_in":600}"#;
    let fresh =
        Grant::from_tokens("k".into(), serde_json::from_str(reply).unwrap(), SCOPES).unwrap();
    assert!(fresh.allows("identity"));
    let store = expired();
    {
        let mut saved = store.load().unwrap().unwrap();
        saved.scope = "gacha.read".into();
        store.save(&saved).unwrap();
    }
    let gate = TokenGate::default();
    let rotated = tauri::async_runtime::block_on(gate.scoped_access_with(
        "k",
        "gacha.read",
        Some("old"),
        &*store,
        async |_, _| Ok(serde_json::from_str(reply).unwrap()),
    ))
    .unwrap();
    assert_eq!(rotated, "new");
    let new = store.load().unwrap().unwrap();
    assert!(new.allows("gacha.read"));
    assert!(!new.allows("identity"));

    let explicit = r#"{"access_token":"a","refresh_token":"r","token_type":"Bearer","expires_in":600,"scope":""}"#;
    assert!(
        !Grant::from_tokens("k".into(), serde_json::from_str(explicit).unwrap(), SCOPES)
            .unwrap()
            .allows("gacha.read")
    );
    assert!(serde_json::from_str::<Tokens>(&explicit.replace(r#""""#, "null")).is_err());
}
