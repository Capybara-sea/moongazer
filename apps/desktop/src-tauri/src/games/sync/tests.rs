// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// Only synthetic exports and temporary databases.
use super::*;

fn configure(storage: &Storage, game: Game, file: &Path, text: &str, anonymous: bool) {
    fs::write(file, text).expect("synthetic export");
    let selections = crate::games::Selections::default();
    let picked =
        crate::games::preview(&selections, game, file.to_owned()).expect("inventory preview");
    assert!(picked.accounts[0].uid.is_none() == anonymous);
    assert!(picked.series == (game == Game::Hsr && !anonymous));
    crate::games::confirm(storage, &selections, game, picked.ticket, 0, 1, true)
        .expect("bound source");
}

#[test]
fn preview_cannot_substitute_changed_data_or_enable_watching_history() {
    use crate::games::{ImportError, Selections, confirm, preview};
    let dir = tempfile::tempdir().expect("working folder");
    let db = Storage::open(dir.path().to_owned());
    let file = dir.path().join("test.json");
    let selections = Selections::default();
    let game = Game::Zzz;
    fs::write(
        &file,
        r#"{"format":"ZOOD","version":1,"characters":[{"key":"Fake","level":10}]}"#,
    )
    .expect("inventory");
    let before = preview(&selections, game, file.clone()).expect("inventory preview");
    fs::write(&file,r#"{"info":{"version":"v4.2"},"nap":[{"uid":"1","timezone":8,"list":[{"id":"1","time":"2026-01-01 08:00:00","gacha_type":"1","item_id":"1"}]}]}"#).expect("history");
    assert!(matches!(
        confirm(&db, &selections, game, before.ticket, 0, 1, true),
        Err(ImportError::Changed)
    ));
    let after = preview(&selections, game, file).expect("history preview");
    assert!(matches!(
        confirm(&db, &selections, game, after.ticket, 0, 1, true),
        Err(ImportError::InvalidFile)
    ));
    assert_eq!(
        confirm(&db, &selections, game, after.ticket, 0, 1, false).expect("manual"),
        1
    );
    assert!(
        db.with_db(|db| db.game_source(game))
            .expect("read")
            .is_none()
    );
}

fn characters(storage: &Storage, game: Game) -> usize {
    storage
        .with_db(|db| {
            Ok(db
                .game_profile(game, 1)?
                .expect("profile")
                .inventory
                .characters
                .len())
        })
        .expect("read")
}

#[test]
fn a_dated_series_checks_account_and_survives_a_restart() {
    let dir = tempfile::tempdir().expect("working folder");
    let db = Storage::open(dir.path().to_owned());
    let game = Game::Hsr;
    let file = dir.path().join("archive_output-2026-01-01T01-00-00.json");
    let first = r#"{"source":"reliquary_archiver","version":4,"metadata":{"uid":1},"characters":[{"id":"1","level":10}]}"#;
    configure(&db, game, &file, first, false);
    let mut m = Monitor::default();
    m.scan(&db, game, Some(false));
    assert!(m.status.phase == Phase::Watching);
    let new = dir.path().join("archive_output-2026-01-01T02-00-00.json");
    fs::write(&new, "{").expect("partial write");
    m.scan(&db, game, Some(true));
    assert!(m.status.phase == Phase::InvalidFile);
    fs::write(&new, first.replace("\"uid\":1", "\"uid\":2")).expect("another account");
    m.scan(&db, game, Some(true));
    assert!(m.status.phase == Phase::WrongAccount);
    assert_eq!(characters(&db, game), 1);
    let next = first.replace("}]", "},{\"id\":\"2\",\"level\":20}]");
    let other = dir.path().join("archive_output-2026-01-01T03-00-00.json");
    fs::write(&other, first.replace("\"uid\":1", "\"uid\":2"))
        .expect("newest belongs to another account");
    fs::write(&new, "{").expect("unfinished earlier file");
    m.scan(&db, game, Some(true));
    assert_eq!(characters(&db, game), 1);
    fs::write(&new, &next).expect("valid newer export");
    m.scan(&db, game, Some(true));
    assert_eq!(characters(&db, game), 2);
    assert_eq!(m.status.revision, 1);
    fs::write(file, first).expect("old export");
    fs::write(dir.path().join("unrelated.json"), first).expect("unrelated file");
    m.scan(&db, game, Some(false));
    assert_eq!(m.status.revision, 1);
    drop(db);
    let db = Storage::open(dir.path().to_owned());
    let mut restarted = Monitor::default();
    restarted.scan(&db, game, Some(true));
    assert_eq!(restarted.status.revision, 0);
    assert_eq!(characters(&db, game), 2);
    db.with_db(|db| db.delete_game_profile(game, 1))
        .expect("delete profile");
    fs::write(new, first).expect("next update");
    restarted.scan(&db, game, Some(true));
    assert!(restarted.status.phase == Phase::Off);
    assert!(
        db.with_db(|db| db.game_profiles(game))
            .expect("list")
            .is_empty()
    );
}

#[test]
fn a_bound_zood_file_updates_without_a_game_and_stops_on_request() {
    let dir = tempfile::tempdir().expect("working folder");
    let db = Storage::open(dir.path().to_owned());
    let file = dir.path().join("test.json");
    let text = r#"{"format":"ZOOD","version":1,"characters":[{"key":"Fake","level":10}]}"#;
    let game = Game::Zzz;
    configure(&db, game, &file, text, true);
    let mut m = Monitor::default();
    let changed = text.replace("}]", "},{\"key\":\"Fake2\",\"level\":15}]");
    fs::write(&file, changed).expect("update");
    m.scan(&db, game, Some(false));
    assert_eq!(characters(&db, game), 2);
    fs::write(
        &file,
        text.replace("\"version\":1", "\"uid\":2,\"version\":1"),
    )
    .expect("another account");
    m.scan(&db, game, Some(true));
    assert!(m.status.phase == Phase::WrongAccount);
    db.with_db(|db| db.stop_game_source(game)).expect("unbind");
    fs::write(file, text).expect("later update");
    m.scan(&db, game, Some(true));
    assert_eq!(characters(&db, game), 2);
    assert!(m.status.phase == Phase::Off);
}

#[test]
fn disc_scan_requires_confirmation_and_keeps_every_s_rank_level_and_other_ranks() {
    use crate::games::{ImportError, Selections, confirm, make_preview, preview};
    use serde_json::json;

    let dir = tempfile::tempdir().expect("temporary folder");
    let storage = Storage::open(dir.path().to_owned());
    let game = Game::Zzz;
    let source = dir.path().join("inventory.json");
    let initial = json!({"format":"ZOOD","version":1,"discs":[
        {"setKey":"Test","slotKey":1,"level":15,"rarity":"S","mainStatKey":"hp","substats":[]},
        {"setKey":"Test","slotKey":1,"level":12,"rarity":"A","mainStatKey":"hp","substats":[]}
    ]});
    configure(&storage, game, &source, &initial.to_string(), true);
    let rows: Vec<_> = (0..=15).map(|level| json!({
        "\u{540d}\u{79f0}":"Test","\u{69fd}\u{4f4d}":1,"\u{54c1}\u{8d28}":"S",
        "\u{7b49}\u{7ea7}":level,"\u{6700}\u{5927}\u{7b49}\u{7ea7}":15,
        "\u{4e3b}\u{5c5e}\u{6027}":{"\u{751f}\u{547d}\u{503c}":123},"\u{526f}\u{5c5e}\u{6027}":[]
    })).collect();
    let data = json!(rows).to_string();
    let selections = Selections::default();
    let mixed = preview(&selections, game, source).expect("mixed ranks");
    assert_eq!(mixed.accounts[0].below_15, 0);
    let partial = dir.path().join("export.partial.json");
    fs::write(&partial, &data).expect("unfinished export");
    assert!(preview(&selections, game, partial).is_err());
    let picked = make_preview(&selections, game, None, data.clone()).expect("scan");
    let account = &picked.accounts[0];
    assert!(account.screen && account.uid.is_none() && !picked.series);
    assert_eq!(account.gear, 16);
    assert_eq!(account.below_15, 15);
    assert!(matches!(
        confirm(&storage, &selections, game, picked.ticket, 0, 1, true),
        Err(ImportError::InvalidFile)
    ));
    let original = storage
        .with_db(|db| db.game_source(game))
        .expect("source")
        .expect("configured");
    assert!(matches!(
        inventory(game, &data, &original),
        Err(Phase::InvalidFile)
    ));
    confirm(&storage, &selections, game, picked.ticket, 0, 1, false).expect("confirmed scan");
    let profile = storage
        .with_db(|db| db.game_profile(game, 1))
        .expect("read")
        .expect("profile");
    let gear = profile.inventory.gear;
    assert_eq!(gear.len(), 17);
    assert_eq!(gear.iter().filter(|g| g.owner_unknown).count(), 16);
    for level in 0..=15 {
        assert_eq!(
            gear.iter()
                .filter(|g| g.rarity == "S" && g.level == level)
                .count(),
            1
        );
    }
    assert_eq!(gear.iter().filter(|g| g.rarity == "A").count(), 1);
    assert!(
        storage
            .with_db(|db| db.game_source(game))
            .expect("source")
            .as_ref()
            == Some(&original)
    );
}
