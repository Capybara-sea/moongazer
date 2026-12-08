// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

#![allow(clippy::unwrap_used, reason = "fixture setup and assertions")]

use super::*;
use serde_json::json;

fn item(id: &str) -> serde_json::Value {
    json!({"Id":id,"GachaType":400,"QueryType":301,"ItemId":10000002,"Time":"2025-01-01T08:30:00+08:00"})
}

#[test]
fn callback_is_exact_state_bound_and_one_shot() {
    let state = RestoreState::default();
    let (pending, mut login) = oauth::start().unwrap();
    let q: std::collections::HashMap<_, _> = login.url.query_pairs().into_owned().collect();
    let nonce = &q["state"];
    assert_eq!(nonce.len(), 43);
    assert_eq!(q["code_challenge_method"], "S256");
    assert_eq!(q["scope"], "identity gacha.read");
    assert_eq!(q["client_id"], "84ff4aed-58ec-4d87-aa0f-cbc629709cb0");
    assert_eq!(q["redirect_uri"], "moongazer://oauth/hutao/callback");
    assert_eq!(login.url.host_str(), Some("homa.snapgenshin.cn"));
    assert!(!q.contains_key("code_verifier"));
    *state.lock().unwrap() = Some(Attempt {
        id: Arc::from("id"),
        phase: AttemptPhase::LoggingIn(Some(pending)),
    });
    for invalid in [
        "moongazer://oauth/hutao/callback?state=wrong&code=c".to_owned(),
        format!("moongazer://oauth/hutao/callback?state={nonce}&state={nonce}&code=c"),
        format!("moongazer://oauth/hutao/callback?state={nonce}&code=c&code=other"),
        format!("moongazer://oauth/hutao/callback?state={nonce}&code=c&error=access_denied"),
        format!("moongazer://other/hutao/callback?state={nonce}&code=c"),
        format!("moongazer://oauth/hutao/callback?state={nonce}&code=c#fragment"),
    ] {
        state.dispatch(&invalid);
        assert!(matches!(
            login.receiver.try_recv(),
            Err(tokio::sync::oneshot::error::TryRecvError::Empty)
        ));
    }
    state.dispatch(&format!(
        "moongazer://oauth/hutao/callback?code=c&state={nonce}"
    ));
    state.dispatch(&format!(
        "moongazer://oauth/hutao/callback?code=again&state={nonce}"
    ));
    assert_eq!(login.receiver.try_recv().unwrap(), Ok("c".to_owned()));
    assert!(matches!(
        state.lock().unwrap().as_ref().unwrap().phase,
        AttemptPhase::LoggingIn(None)
    ));
}

#[test]
fn denying_or_canceling_ends_only_its_own_attempt() {
    let (pending, login) = oauth::start().unwrap();
    let state = login
        .url
        .query_pairs()
        .find(|(k, _)| k == "state")
        .unwrap()
        .1;
    assert_eq!(
        pending.read_callback(&format!(
            "moongazer://oauth/hutao/callback?state={state}&error=access_denied"
        )),
        Some(Err(RestoreError::AccessDenied))
    );
    let restore = RestoreState::default();
    let ticket = Arc::<str>::from("sameId");
    *restore.lock().unwrap() = Some(Attempt {
        id: ticket.clone(),
        phase: AttemptPhase::LoggingIn(Some(pending)),
    });
    restore.cancel("different").unwrap();
    assert!(matching(&mut restore.lock().unwrap(), &ticket).is_ok());
    restore.cancel("sameId").unwrap();
    assert!(matching(&mut restore.lock().unwrap(), &ticket).is_err());
    assert!(tauri::async_runtime::block_on(login.receiver).is_err());
}

#[test]
fn failed_or_canceled_account_switch_keeps_saved_account() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    fn candidate() -> LoginResult {
        let grant = serde_json::from_value(json!({
            "key":"new-account", "subject":"new-subject", "access":"test-access",
            "refresh":"test-refresh", "expires_ms":600_000, "scope":"gacha.read",
        }))
        .unwrap();
        LoginResult {
            passport: Passport {
                client: Client::new(),
                key: "new-account".into(),
            },
            entries: vec![BackupEntry {
                uid: 100_000_003,
                item_count: 1,
            }],
            grant: Some(grant),
        }
    }
    let state = RestoreState::default();
    let save = std::cell::RefCell::new("old-account".to_owned());
    let record_save = |grant: &oauth::Grant| {
        *save.borrow_mut() = grant.key.clone();
        Ok(())
    };
    for case in ["failed", "canceled", "complete"] {
        let ticket = Arc::<str>::from(case);
        *state.lock().unwrap() = Some(Attempt {
            id: ticket.clone(),
            phase: AttemptPhase::LoggingIn(None),
        });
        match case {
            "failed" => {
                let error = state
                    .finish_login(&ticket, Err(RestoreError::ServiceUnavailable), record_save)
                    .err();
                assert_eq!(error, Some(RestoreError::ServiceUnavailable));
                assert_eq!(&*save.borrow(), "old-account");
            }
            "canceled" => {
                state.cancel(case).unwrap();
                let error = state
                    .finish_login(&ticket, Ok(candidate()), record_save)
                    .err();
                assert_eq!(error, Some(RestoreError::Canceled));
                assert_eq!(&*save.borrow(), "old-account");
            }
            _ => {
                assert_eq!(
                    state
                        .finish_login(&ticket, Ok(candidate()), record_save)
                        .unwrap()
                        .len(),
                    1
                );
                assert_eq!(&*save.borrow(), "new-account");
                assert_eq!(state.passport(case).unwrap().key, "new-account");
            }
        }
    }
}

#[test]
fn paged_restore_preserves_integer_ids_and_dual_banner_type() {
    let a = json!({"Items":[item("9007199254740997"),item("9007199254740995")],"NextBeforeId":"9007199254740995"});
    let (first, cursor) = parse_page(a.to_string().as_bytes(), None, 2).unwrap();
    assert_eq!(first[0].id, 9_007_199_254_740_997);
    assert_eq!(first[0].gacha_type, 400);
    assert_eq!(first[0].time, 1_735_691_400_000);
    let b = json!({"Items":[item("9007199254740994")],"NextBeforeId":null});
    let (last, end) = parse_page(b.to_string().as_bytes(), cursor.as_deref(), 1).unwrap();
    assert!(end.is_none());
    let mut db = storage::Db::open_in_memory().unwrap();
    let merged = [first, last].concat();
    let batch = [(100_000_003, merged.as_slice())];
    assert_eq!(
        db.import_selection("HutaoCloud", 0, &batch, &[], &[])
            .unwrap()
            .wishes,
        [3]
    );
    assert_eq!(
        db.import_selection("HutaoCloud", 0, &batch, &[], &[])
            .unwrap()
            .wishes,
        [0]
    );
}

#[test]
fn rejects_bad_pages_repeated_cursors_and_oversized_batches() {
    let bad = |v: serde_json::Value, before: Option<&str>, max| {
        parse_page(v.to_string().as_bytes(), before, max).err()
    };
    let mut wish = item("7");
    wish["QueryType"] = json!(400);
    assert_eq!(
        bad(json!({"Items":[wish]}), None, 1),
        Some(RestoreError::InvalidBackup)
    );
    assert_eq!(
        bad(json!({"Items":[item("08")]}), None, 1),
        Some(RestoreError::InvalidBackup)
    );
    assert_eq!(
        bad(json!({"Items":[item("8")],"NextBeforeId":"7"}), None, 1),
        Some(RestoreError::InvalidBackup)
    );
    assert_eq!(
        bad(json!({"Items":[],"NextBeforeId":"7"}), None, 1),
        Some(RestoreError::InvalidBackup)
    );
    assert_eq!(
        bad(json!({"Items":[item("9")]}), Some("9"), 1),
        Some(RestoreError::InvalidBackup)
    );
    assert_eq!(
        bad(json!({"Items":[item("9")]}), None, 0),
        Some(RestoreError::BackupTooLarge)
    );
    assert_eq!(
        bad(json!({"Items":[item("9"),item("9")]}), None, 2),
        Some(RestoreError::InvalidBackup)
    );
}
