// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

#![allow(clippy::unwrap_used, reason = "fixture setup and test assertions")]

use super::*;
use std::io::{Read, Write};
use std::net::TcpListener;

const FIRST_UID: &[u8] = br#"{
  "retcode": 0,
  "data": [
    { "Id": "9007199254740993", "GachaType": 400, "QueryType": 301, "ItemId": 10000002, "Time": "2025-01-01T08:30:00+08:00" }
  ]
}"#;

const SECOND_UID: &[u8] = br#"{
  "retcode": 0,
  "data": [
    { "Id": "9007199254740994", "GachaType": 302, "QueryType": 302, "ItemId": 420, "Time": "2025-01-01T00:30:00Z" }
  ]
}"#;

#[test]
fn passport_business_denial_is_detected_even_with_http_ok() {
    let body = br#"{"retcode":514002,"message":"login required"}"#;
    for expected in [
        RestoreError::InvalidCredentials,
        RestoreError::SessionExpired,
    ] {
        assert_eq!(
            read_envelope::<Vec<CloudEntry>>(StatusCode::OK, body, expected).err(),
            Some(expected)
        );
    }
    assert_eq!(
        read_envelope::<Vec<CloudEntry>>(StatusCode::NOT_FOUND, b"", RestoreError::SessionExpired)
            .err(),
        Some(RestoreError::ServiceUnavailable),
    );
}

#[test]
fn password_request_encrypts_credentials_and_the_fresh_device() {
    let private_key = rsa::RsaPrivateKey::new(&mut OsRng, 1024).unwrap();
    let public_key = private_key.to_public_key();
    let request = || {
        Passport::login_request_with_key(&public_key, " player@example.test ", " fixture ".into())
            .unwrap()
    };
    let first = request();
    assert_ne!(first.device_id, request().device_id);
    let decrypt = |value: &str| {
        private_key
            .decrypt(Oaep::new::<Sha1>(), &STANDARD.decode(value).unwrap())
            .unwrap()
    };
    assert_eq!(
        decrypt(first.credentials["UserName"].as_str().unwrap()),
        b"player@example.test"
    );
    assert_eq!(
        decrypt(first.credentials["Password"].as_str().unwrap()),
        b" fixture "
    );
    assert_eq!(
        decrypt(&first.encrypted_device_id),
        first.device_id.as_bytes()
    );
    assert!(Passport::login_request("player@example.test".into(), "fixture".into()).is_ok());
}

#[test]
fn canceled_or_superseded_logins_cannot_claim_or_replace_a_session() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let state = RestoreState::default();
    state.begin("canceled".into()).unwrap();
    state.take("canceled").unwrap();
    state.begin("attempt".into()).unwrap();
    assert_eq!(state.claim("canceled").err(), Some(RestoreError::Canceled));

    let old_ticket = state.claim("attempt").unwrap();
    assert_eq!(state.claim("attempt").err(), Some(RestoreError::Canceled));
    assert_eq!(
        state.begin("attempt".into()).err(),
        Some(RestoreError::Canceled)
    );
    state.take("attempt").unwrap();
    state.begin("attempt".into()).unwrap();
    let ticket = state.claim("attempt").unwrap();
    let passport = Arc::new(Passport {
        client: Client::new(),
        access_token: "fixture".into(),
        encrypted_device_id: "fixture".into(),
    });
    state.finish_login(&ticket, Some(passport.clone())).unwrap();
    assert_eq!(
        state.finish_login(&old_ticket, None),
        Err(RestoreError::Canceled)
    );
    assert_eq!(
        state.finish_login(&old_ticket, Some(passport.clone())),
        Err(RestoreError::Canceled)
    );
    assert!(Arc::ptr_eq(&state.passport("attempt").unwrap(), &passport));
}

#[test]
fn revocation_checks_the_business_result() {
    assert!(revocation_succeeded(StatusCode::OK, br#"{"retcode":0}"#));
    assert!(!revocation_succeeded(StatusCode::OK, br#"{"retcode":1}"#));
    assert!(!revocation_succeeded(
        StatusCode::UNAUTHORIZED,
        br#"{"retcode":0}"#
    ));
}

#[test]
fn response_limit_checks_declared_and_chunked_bodies() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let fetch = |reply: &'static [u8]| {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut connection, _) = listener.accept().unwrap();
            connection
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut request = [0; 1024];
            assert_ne!(connection.read(&mut request).unwrap(), 0);
            connection.write_all(reply).unwrap();
        });
        let client = Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(3))
            .build()
            .unwrap();
        let result =
            tauri::async_runtime::block_on(response(client.get(format!("http://{address}")), 4));
        server.join().unwrap();
        result
    };
    assert_eq!(
        fetch(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nabcde").err(),
        Some(RestoreError::BackupTooLarge)
    );
    assert_eq!(
        fetch(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nab\r\n3\r\ncde\r\n0\r\n\r\n").err(),
        Some(RestoreError::BackupTooLarge)
    );
    assert_eq!(
        fetch(
            b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nab\r\n2\r\ncd\r\n0\r\n\r\n"
        )
        .unwrap()
        .1,
        b"abcd"
    );
}

#[test]
fn restores_all_selected_accounts_and_skips_existing_ids() {
    let items = HashMap::from([(
        10_000_002,
        ItemMeta {
            name: "Test character".into(),
            item_type: "Character".into(),
            rank: 5,
        },
    )]);
    let batches = [
        (
            100_000_001,
            parse_wishes(StatusCode::OK, FIRST_UID, &items, 2).unwrap(),
        ),
        (
            100_000_002,
            parse_wishes(StatusCode::OK, SECOND_UID, &items, 1).unwrap(),
        ),
    ];
    let imports = batches
        .iter()
        .map(|(uid, rows)| (*uid, rows.as_slice()))
        .collect::<Vec<_>>();
    let mut db = storage::Db::open_in_memory().unwrap();
    assert_eq!(
        db.import_hutao("HutaoCloud", 0, &imports, &[]).unwrap().0,
        [1, 1]
    );
    assert_eq!(
        db.import_hutao("HutaoCloud", 0, &imports, &[]).unwrap().0,
        [0, 0]
    );
    let first = &db.wishes(100_000_001).unwrap()[0];
    assert_eq!(first.id, 9_007_199_254_740_993);
    assert_eq!(first.gacha_type, 400);
    assert_eq!(first.time, 1_735_691_400_000);
    assert_eq!(first.rank, 5);
    assert_eq!(db.wishes(100_000_002).unwrap()[0].rank, 0);
}

#[test]
fn rejects_unavailable_uids_and_malformed_records() {
    let items = HashMap::new();
    assert_eq!(
        parse_wishes(StatusCode::OK, FIRST_UID, &items, 0).err(),
        Some(RestoreError::BackupTooLarge),
    );
    assert_eq!(
        parse_wishes(StatusCode::OK, br#"{"retcode":0,"data":[]}"#, &items, 1).err(),
        Some(RestoreError::InvalidSelection),
    );
    assert_eq!(
        parse_wishes(StatusCode::OK, br#"{"retcode":514002}"#, &items, 1).err(),
        Some(RestoreError::SessionExpired),
    );
    let mut malformed = serde_json::from_slice::<Value>(SECOND_UID).unwrap();
    malformed["data"][0]["Time"] = json!("2025-02-30T12:00:00Z");
    assert_eq!(
        parse_wishes(StatusCode::OK, malformed.to_string().as_bytes(), &items, 1).err(),
        Some(RestoreError::InvalidBackup),
    );
}
