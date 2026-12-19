// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

#![allow(clippy::unwrap_used, reason = "fixture setup and test assertions")]

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;

use rusqlite::Connection;
use serde_json::json;
use storage::Db;

use super::*;

const WISH_TABLES: &str = "
    CREATE TABLE gacha_archives (InnerId TEXT, Uid TEXT);
    CREATE TABLE gacha_items (InnerId TEXT, ArchiveId TEXT, Id INTEGER, GachaType INTEGER,
                             ItemId INTEGER, Time TEXT);
";

fn metadata() -> HashSet<u32> {
    HashSet::from([10_000_002])
}

#[test]
fn discovers_both_documents_folders_even_if_one_lacks_the_database() {
    let root = tempfile::tempdir().unwrap();
    assert!(discover(root.path()).is_empty());
    let stable = root.path().join("Hutao");
    fs::create_dir(&stable).unwrap();
    fs::write(stable.join(source::DB_FILE), b"database").unwrap();
    let folders = discover(root.path());
    assert_eq!(folders.len(), 1);
    assert!(folders[0].has_database);
    let alpha = root.path().join("HutaoAlpha");
    fs::create_dir(&alpha).unwrap();
    assert_eq!(discover(root.path()).len(), 2);
    assert!(!discover(root.path())[1].has_database);
}

#[test]
fn distinguishes_a_missing_corrupt_or_unrelated_database() {
    let root = tempfile::tempdir().unwrap();
    let inspect = || source::with_copy(root.path(), |copy| read::read(copy, &metadata()));
    assert!(matches!(inspect(), Err(ImportError::MissingDatabase)));
    let path = root.path().join(source::DB_FILE);
    fs::write(&path, b"not a sqlite database").unwrap();
    assert!(matches!(inspect(), Err(ImportError::InvalidDatabase)));
    fs::remove_file(&path).unwrap();
    Connection::open(&path)
        .unwrap()
        .execute_batch("CREATE TABLE unrelated (id INTEGER)")
        .unwrap();
    assert!(matches!(inspect(), Err(ImportError::UnsupportedDatabase)));
}

#[test]
fn reads_committed_wal_records_from_the_copy_and_leaves_source_files_alone() {
    let root = tempfile::tempdir().unwrap();
    let source_conn = Connection::open(root.path().join(source::DB_FILE)).unwrap();
    source_conn
        .execute_batch("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;")
        .unwrap();
    source_conn.execute_batch(WISH_TABLES).unwrap();
    source_conn
        .execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
        .unwrap();
    source_conn.execute_batch("
        INSERT INTO gacha_archives VALUES ('a', '123456789');
        INSERT INTO gacha_items VALUES ('i', 'a', 1764000000000000123, 400, 10000002, '2025-01-02 03:04:05-07:00');
    ").unwrap();
    let files = ["Userdata.db", "Userdata.db-wal", "Userdata.db-shm"];
    let before = files.map(|name| fs::read(root.path().join(name)).unwrap());
    let prepared = source::with_copy(root.path(), |copy| read::read(copy, &metadata())).unwrap();
    let Data::Wishes(wishes) = &prepared.datasets[0].data else {
        panic!("a wish dataset");
    };
    assert_eq!(wishes.len(), 1);
    assert_eq!(wishes[0].id, 1_764_000_000_000_000_123);
    assert_eq!(wishes[0].gacha_type, 400);
    assert_eq!(
        wishes[0].time,
        crate::wishes::parse_time("2025-01-02 03:04:05", -7).unwrap()
    );
    assert_eq!(
        files.map(|name| fs::read(root.path().join(name)).unwrap()),
        before
    );
}

#[test]
fn imports_only_supported_datasets_and_resolves_their_uids() {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch(WISH_TABLES).unwrap();
    db.execute_batch("
        INSERT INTO gacha_archives VALUES ('a', '123456789'), ('b', '1234567890');
        INSERT INTO gacha_items VALUES
            ('1', 'a', 3, 400, 10000002, '2024-12-01 07:00:01.1234567+05:30'),
            ('2', 'a', 4, 500, 55555, '2024-12-01 07:00:03+05:30'),
            ('3', 'a', 5, 121, 10000002, '2024-12-01 07:00:04+05:30'),
            ('4', 'b', 6, 301, 10000002, '2024-12-01 03:00:09-07:00'),
            ('5', 'b', 7, 301, 10000002, 'invalid timestamp');
        CREATE TABLE achievement_archives (InnerId TEXT, Name TEXT);
        CREATE TABLE achievements (InnerId TEXT, ArchiveId TEXT, Id INTEGER, Current INTEGER,
            Status INTEGER, Time TEXT);
        INSERT INTO achievement_archives VALUES ('ach', 'Achievements');
        INSERT INTO achievements VALUES ('ar', 'ach', 81000, 100, 3, '2024-06-01 09:00:00+08:00');
        CREATE TABLE cultivate_projects (InnerId TEXT, Name TEXT);
        CREATE TABLE cultivate_entries (InnerId TEXT, ProjectId TEXT, Type INTEGER, Id INTEGER);
        CREATE TABLE cultivate_entry_level_informations (InnerId TEXT, EntryId TEXT,
            AvatarLevelFrom INTEGER, AvatarLevelTo INTEGER, SkillALevelFrom INTEGER, SkillALevelTo INTEGER,
            SkillELevelFrom INTEGER, SkillELevelTo INTEGER, SkillQLevelFrom INTEGER, SkillQLevelTo INTEGER,
            WeaponLevelFrom INTEGER, WeaponLevelTo INTEGER, AvatarIsPromoting INTEGER, WeaponIsPromoting INTEGER);
        CREATE TABLE cultivate_items (InnerId TEXT, EntryId TEXT, ItemId INTEGER, Count INTEGER, IsFinished INTEGER);
        CREATE TABLE inventory_items (InnerId TEXT, ProjectId TEXT, ItemId INTEGER, Count INTEGER);
        INSERT INTO cultivate_projects VALUES ('p', 'Project');
        INSERT INTO cultivate_entries VALUES ('e', 'p', 1, 10000002);
        INSERT INTO cultivate_entries VALUES ('w', 'p', 2, 11301), ('f', 'p', 3, 222);
        INSERT INTO cultivate_entry_level_informations VALUES ('l', 'e', 20, 80, 1, 6, 2, 8, 3, 9, 0, 0, 1, 0);
        INSERT INTO cultivate_entry_level_informations VALUES ('wl', 'w', 0, 0, 0, 0, 0, 0, 0, 0, 40, 40, 0, 1);
        INSERT INTO cultivate_items VALUES ('m', 'e', 201, 35, 1);
        INSERT INTO inventory_items VALUES ('i', 'p', 201, 85);
        CREATE TABLE avatar_infos (InnerId TEXT, Uid TEXT, RefreshTime TEXT, Info2 TEXT);
        CREATE TABLE spiral_abysses (InnerId TEXT, Uid TEXT, ScheduleId INTEGER, SpiralAbyss TEXT);
        CREATE TABLE role_combats (InnerId TEXT, Uid TEXT, ScheduleId INTEGER, RoleCombatData TEXT);
        CREATE TABLE hard_challenges (InnerId TEXT, Uid TEXT, ScheduleId INTEGER, HardChallengeData TEXT);
        CREATE TABLE daily_notes (InnerId TEXT, Uid TEXT, RefreshTime TEXT, DailyNote TEXT);
    ").unwrap();
    for (sql, record) in [
        (
            "INSERT INTO avatar_infos VALUES ('c', '123456789', '2025-01-02 03:04:05+08:00', ?1)",
            json!({ "base": { "id": 10000002, "level": 90 }, "weapon": { "id": 11501, "url": "private" }, "skills": [{ "skill_id": 1, "level": 9 }] }),
        ),
        (
            "INSERT INTO spiral_abysses VALUES ('s', '123456789', 42, ?1)",
            json!({ "start_time": "1735000000", "total_star": 32, "floors": [{ "index": 12, "levels": [{ "index": 3, "battles": [{ "avatars": [{ "id": 10000002 }] }] }] }] }),
        ),
        (
            "INSERT INTO spiral_abysses VALUES ('s2', '1234567890', 42, ?1)",
            json!({ "total_star": 15 }),
        ),
        (
            "INSERT INTO spiral_abysses VALUES ('invalid', '000000000', 42, ?1)",
            json!({ "total_star": 5 }),
        ),
        (
            "INSERT INTO role_combats VALUES ('t', '123456789', 42, ?1)",
            json!({ "stat": { "difficulty_id": 2, "medal_num": 3 }, "detail": { "rounds_data": [{ "round_id": 2, "avatars": [{ "avatar_id": 10000002 }] }] } }),
        ),
        (
            "INSERT INTO hard_challenges VALUES ('h', '123456789', 42, ?1)",
            json!({ "single": { "best": { "second": 30, "difficulty": 3 }, "challenge": [{ "second": 109, "teams": [{ "id": 10000002 }] }] } }),
        ),
        (
            "INSERT INTO daily_notes VALUES ('n', '123456789', '2025-01-02 03:04:05+08:00', ?1)",
            json!({ "current_resin": 20, "current_home_coin": 100, "calendar_url": "private", "expeditions": [{ "status": "Ongoing", "remained_time": "60" }] }),
        ),
    ] {
        db.execute(sql, [record.to_string()]).unwrap();
    }
    let mut prepared = read::read(&db, &metadata()).unwrap();
    let catalog = planning::Catalog {
        items: HashMap::from([
            (
                10_000_002,
                planning::Item {
                    key: "Ayaka".to_owned(),
                    kind: planning::TargetKind::Character,
                    caps: vec![20, 40, 50, 60, 70, 80, 90],
                },
            ),
            (
                11_301,
                planning::Item {
                    key: "HarbingerOfDawn".to_owned(),
                    kind: planning::TargetKind::Weapon,
                    caps: vec![20, 40, 50, 60, 70, 80, 90],
                },
            ),
        ]),
        talent_phases: [0, 1, 2, 2, 3, 3, 4, 5, 6, 6],
    };
    prepared.prepare_projects(&catalog);
    assert_eq!(prepared.diagnostics.len(), 1);
    assert!(matches!(prepared.diagnostics[0].kind, Kind::Abyss));
    assert_eq!(prepared.diagnostics[0].skipped, 1);
    assert_eq!(prepared.datasets.len(), 7);
    for (id, dataset) in prepared.datasets.iter().enumerate() {
        assert_eq!(id, dataset.summary.id);
    }
    let first = &prepared.datasets[0];
    assert_eq!(
        (
            first.summary.records,
            first.summary.unknown_items,
            first.summary.skipped
        ),
        (2, 1, 1)
    );
    let Data::Wishes(wishes) = &first.data else {
        panic!("wish dataset")
    };
    assert_eq!(
        wishes[0].time,
        crate::wishes::parse_time("2024-12-01 01:30:01", 0).unwrap() + 123
    );
    assert_eq!(wishes[1].name, "");
    assert_eq!(wishes[1].item_id, 55_555);
    assert_eq!(prepared.datasets[1].summary.uid, Some(1_234_567_890));
    assert_eq!(prepared.datasets[1].summary.skipped, 1);
    let project = &prepared.datasets[2];
    let project_uid = 1_234_567_890;
    assert_eq!((project.summary.records, project.summary.skipped), (2, 1));
    assert_eq!(project.summary.uid, None);
    assert!(matches!(
        project.selected_uid(None),
        Err(ImportError::ProjectUidRequired)
    ));
    assert!(matches!(
        project.selected_uid(Some(123)),
        Err(ImportError::ProjectUidRequired)
    ));
    let mut seasons = Vec::new();
    let mut goals = Vec::new();
    for d in &prepared.datasets {
        match &d.data {
            Data::History(records) => {
                assert!(matches!(
                    d.selected_uid(Some(project_uid)),
                    Err(ImportError::InvalidSelection)
                ));
                seasons.push(ChallengeSeasons {
                    uid: d.selected_uid(None).unwrap(),
                    kind: d.summary.kind.name(),
                    seasons: records,
                });
            }
            Data::Project(project) => goals.push(PlannerGoals {
                uid: d.selected_uid(Some(project_uid)).unwrap(),
                goals: project,
            }),
            Data::Wishes(_) => {}
        }
    }
    assert_eq!((seasons.len(), goals.len()), (4, 1));
    let mut destination = Db::open_in_memory().unwrap();
    let selected = [(first.summary.uid.unwrap(), wishes.as_slice())];
    let counts = destination
        .import_selection("Hutao", 1, &selected, &seasons, &goals)
        .unwrap();
    assert_eq!((counts.wishes, counts.goals), (vec![2], vec![2]));
    assert_eq!(destination.wish_uids().unwrap(), [123_456_789]);
    assert_eq!(destination.wishes(123_456_789).unwrap(), *wishes);
    let native: Value = serde_json::from_str(
        &destination
            .setting(&storage::planner_key(project_uid))
            .unwrap()
            .unwrap(),
    )
    .unwrap();
    assert_eq!(
        native["goals"][0]["to"]["stage"],
        json!({ "level": 80, "phase": 6 })
    );
    assert_eq!(
        native["goals"][0]["to"]["talents"],
        json!({ "auto": 6, "skill": 8, "burst": 9 })
    );
    assert_eq!(native["goals"][1]["to"], json!({ "level": 40, "phase": 2 }));
    assert!(
        destination
            .setting(&storage::planner_key(123_456_789))
            .unwrap()
            .is_none()
    );
    assert_eq!(
        destination.challenge_history(project_uid, "abyss").unwrap()[0]["total_star"],
        15
    );
    for kind in ["abyss", "theater", "stygian"] {
        let history = destination.challenge_history(123_456_789, kind).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0]["season"], 42);
    }
}

#[test]
fn plans_characters_past_90_at_the_last_cap_with_their_talents() {
    let catalog = planning::Catalog {
        items: HashMap::from([(
            10_000_002,
            planning::Item {
                key: "Ayaka".to_owned(),
                kind: planning::TargetKind::Character,
                caps: vec![20, 40, 50, 60, 70, 80, 90],
            },
        )]),
        talent_phases: [0, 1, 2, 2, 3, 3, 4, 5, 6, 6],
    };
    for (from, level) in [(95, 95), (100, 100), (80, 100)] {
        let entry = json!({
            "target_id": 10_000_002, "target_type": 1,
            "levels": {
                "avatar_level_from": from, "avatar_level_to": level,
                "skill_a_level_from": 6, "skill_a_level_to": 9,
                "skill_e_level_from": 6, "skill_e_level_to": 6,
                "skill_q_level_from": 6, "skill_q_level_to": 6,
            }
        });
        let goals = catalog.goals(&[entry]);
        assert_eq!(goals.len(), 1);
        assert_eq!(
            goals[0]["to"],
            json!({
                "stage": { "level": 90, "phase": 6 },
                "talents": { "auto": 9, "skill": 0, "burst": 0 }
            })
        );
    }
}

#[test]
#[ignore = "set MOONGAZER_HUTAO_TEST_ROOT to Documents containing a Hutao or HutaoAlpha database"]
fn reads_local_databases_using_the_read_only_source_copy_path() {
    let documents = PathBuf::from(std::env::var_os("MOONGAZER_HUTAO_TEST_ROOT").unwrap());
    let folders: Vec<_> = discover(&documents)
        .into_iter()
        .filter(|folder| folder.has_database)
        .collect();
    assert!(!folders.is_empty(), "no Snap Hutao database found");
    let items = metadata();
    for folder in folders {
        source::with_copy(Path::new(&folder.path), |copy| read::read(copy, &items))
            .unwrap_or_else(|error| panic!("could not read {}: {error:?}", folder.name));
    }
}
