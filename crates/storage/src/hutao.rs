// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! The historical archives selected in a Snap Hutao import, kept separately
//! from Moongazer's account snapshots.

use std::collections::HashMap;

use anyhow::{Context, Result};
use rusqlite::{OptionalExtension, Transaction, params};
use serde_json::{Value, json};

use crate::wishes::insert_wishes;
use crate::{Db, Wish};

pub(super) fn create_archives(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "
        CREATE TABLE hutao_archives (
            id INTEGER PRIMARY KEY,
            kind TEXT NOT NULL,
            source TEXT NOT NULL,
            source_key TEXT NOT NULL,
            fingerprint BLOB NOT NULL,
            name TEXT,
            uid INTEGER,
            records INTEGER NOT NULL,
            first_at INTEGER,
            last_at INTEGER,
            imported_at INTEGER NOT NULL,
            entries TEXT NOT NULL,
            UNIQUE (kind, source_key, fingerprint)
        );
        ",
    )?;
    Ok(())
}

pub(super) fn add_planner_receipts(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "ALTER TABLE hutao_archives ADD COLUMN planner_applied INTEGER NOT NULL DEFAULT 0;
         CREATE INDEX hutao_archives_by_uid ON hutao_archives (kind, uid, id);",
    )?;
    Ok(())
}

pub fn planner_key(uid: u64) -> String {
    format!("planner:{uid}")
}

pub fn hutao_goal_prefix(project: &str) -> String {
    format!("hutao:{}:{project}:", project.len())
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, reason = "fixture setup and test assertions")]

    use super::*;
    use serde_json::json;

    fn archive(kind: &'static str, version: u8, entries: Vec<Value>) -> HutaoArchive {
        HutaoArchive {
            kind,
            source_key: "archive-id".to_owned(),
            fingerprint: [version; 32],
            name: Some("Archive".to_owned()),
            first_at: None,
            last_at: None,
            entries,
        }
    }

    fn wish(id: u64, gacha_type: u32) -> Wish {
        Wish {
            id,
            gacha_type,
            item_id: 100,
            name: String::new(),
            item_type: String::new(),
            rank: 4,
            time: 0,
        }
    }

    #[test]
    fn imports_native_goals_preserves_existing_goals_and_moves_only_the_projects_own_goals() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let corrected_uid = 1_234_567_890;
        db.set_setting(&planner_key(uid), r#"{"version":1,"focus":"ready","goals":[{"id":"mine","kind":"character","key":"Amber","to":{"stage":{"level":80,"phase":5}}}]}"#).unwrap();
        db.add_wishes(7, &[wish(1, 400)]).unwrap();
        let batches = [(7, &[wish(1, 301), wish(2, 301)][..])];
        let first = archive("cultivation", 1, Vec::new());
        let prefix = hutao_goal_prefix(&first.source_key);
        let goals = [
            json!({"id":format!("{prefix}10000021"),"kind":"character","key":"Amber"}),
            json!({"id":format!("{prefix}11301"),"kind":"weapon","key":"HarbingerOfDawn"}),
        ];
        let project = |uid| HutaoImport {
            uid,
            archive: &first,
            goals: Some(&goals),
        };
        assert_eq!(
            db.import_hutao("Hutao", 1, &batches, &[project(uid)])
                .unwrap(),
            (vec![1], vec![1])
        );
        assert_eq!(
            db.import_hutao("HutaoAlpha", 2, &batches, &[project(uid)])
                .unwrap(),
            (vec![0], vec![0])
        );
        assert_eq!(db.wishes(7).unwrap()[0].gacha_type, 400);
        assert_eq!(plan(&db, uid)["focus"], "ready");
        assert_eq!(plan(&db, uid)["goals"][0]["to"]["stage"]["level"], 80);
        assert_eq!(plan(&db, uid)["goals"][1], goals[1]);
        assert!(db.setting(&planner_key(corrected_uid)).unwrap().is_none());
        db.import_hutao("Hutao", 3, &[], &[project(corrected_uid)])
            .unwrap();
        assert_eq!(plan(&db, uid)["goals"].as_array().unwrap().len(), 1);
        assert_eq!(
            plan(&db, corrected_uid)["goals"],
            json!([goals[1], goals[0]])
        );
        assert_eq!(db.hutao_planner_uids().unwrap(), [corrected_uid]);
    }

    fn plan(db: &Db, uid: u64) -> Value {
        serde_json::from_str(&db.setting(&planner_key(uid)).unwrap().unwrap()).unwrap()
    }

    #[test]
    fn an_old_bound_project_is_applied_once_and_user_removals_are_kept() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let old = archive("cultivation", 1, vec![json!({"entry": 1})]);
        let latest = archive("cultivation", 2, vec![json!({"entry": 2})]);
        for archive in [&old, &latest] {
            db.import_hutao(
                "Hutao",
                1,
                &[],
                &[HutaoImport {
                    uid,
                    archive,
                    goals: None,
                }],
            )
            .unwrap();
        }
        let saved = db
            .planner_with_hutao(uid, |_, entries| {
                assert_eq!(entries, [json!({"entry": 2})]);
                vec![json!({"id":"legacy","kind":"character","key":"Amber"})]
            })
            .unwrap();
        assert!(saved.unwrap().contains("legacy"));
        db.set_setting(&planner_key(uid), r#"{"version":1,"goals":[]}"#)
            .unwrap();
        db.planner_with_hutao(uid, |_, _| panic!("already applied"))
            .unwrap();
        assert_eq!(plan(&db, uid)["goals"], json!([]));
    }

    #[test]
    fn importing_an_older_project_revision_leaves_a_newer_revision_pending() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let old = archive("cultivation", 1, vec![json!({"entry": 1})]);
        let latest = archive("cultivation", 2, vec![json!({"entry": 2})]);
        db.import_hutao(
            "Hutao",
            1,
            &[],
            &[&old, &latest].map(|archive| HutaoImport {
                uid,
                archive,
                goals: None,
            }),
        )
        .unwrap();
        let old_goal = json!({"id":"amber","kind":"character","key":"Amber"});
        let new_goal = json!({"id":"lisa","kind":"character","key":"Lisa"});
        let backup = [HutaoImport {
            uid,
            archive: &old,
            goals: Some(std::slice::from_ref(&old_goal)),
        }];
        assert_eq!(db.import_hutao("Hutao", 2, &[], &backup).unwrap().1, [1]);
        assert_eq!(db.import_hutao("Hutao", 3, &[], &backup).unwrap().1, [0]);
        db.planner_with_hutao(uid, |_, entries| {
            assert_eq!(entries, latest.entries);
            vec![old_goal.clone(), new_goal.clone()]
        })
        .unwrap();
        assert_eq!(plan(&db, uid)["goals"], json!([old_goal, new_goal]));
        db.planner_with_hutao(uid, |_, _| panic!("already applied"))
            .unwrap();
    }

    #[test]
    fn conflicting_uid_correction_preserves_the_edited_goal_and_rolls_back() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let corrected_uid = 1_234_567_890;
        let archive = archive("cultivation", 1, Vec::new());
        let original = json!({
            "id": format!("{}11301", hutao_goal_prefix(&archive.source_key)),
            "kind": "weapon",
            "key": "HarbingerOfDawn",
            "to": { "level": 40, "phase": 1 }
        });
        let project = |uid| HutaoImport {
            uid,
            archive: &archive,
            goals: Some(std::slice::from_ref(&original)),
        };
        db.import_hutao("Hutao", 1, &[], &[project(uid)]).unwrap();
        let mut source = plan(&db, uid);
        source["goals"][0]["to"] = json!({"level": 80, "phase": 5});
        db.set_setting(&planner_key(uid), &source.to_string())
            .unwrap();
        let destination = json!({
            "version": 1,
            "goals": [{
                "id": "my-weapon",
                "kind": "weapon",
                "key": "HarbingerOfDawn",
                "to": { "level": 50, "phase": 2 }
            }]
        });
        db.set_setting(&planner_key(corrected_uid), &destination.to_string())
            .unwrap();

        let batches = [(corrected_uid, &[wish(1, 301)][..])];
        let correction = [project(corrected_uid)];
        let error = db
            .import_hutao("Hutao", 2, &batches, &correction)
            .unwrap_err();
        assert!(error.is::<HutaoPlanConflict>());
        assert_eq!(plan(&db, uid), source);
        assert_eq!(plan(&db, corrected_uid), destination);
        assert_eq!(db.hutao_project_uids().unwrap()[&archive.source_key], uid);
        assert!(db.wishes(corrected_uid).unwrap().is_empty());

        db.set_setting(&planner_key(corrected_uid), r#"{"version":1,"goals":[]}"#)
            .unwrap();
        db.import_hutao("Hutao", 3, &batches, &correction).unwrap();
        assert_eq!(plan(&db, uid)["goals"], json!([]));
        assert_eq!(plan(&db, corrected_uid)["goals"], source["goals"]);
        assert_eq!(
            db.hutao_project_uids().unwrap()[&archive.source_key],
            corrected_uid
        );
    }

    #[test]
    fn challenge_history_shows_latest_season_per_uid_and_kind() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let other = 1_234_567_890;
        let first = archive(
            "abyss",
            1,
            vec![
                json!({"season": 2}),
                json!({"season": 10, "total_star": 30}),
            ],
        );
        let second = archive("abyss", 2, vec![json!({"season": 10, "total_star": 36})]);
        let third = archive("abyss", 3, vec![json!({"season": 10, "total_star": 13})]);
        let theater = archive("theater", 1, vec![json!({"season": 10, "medals": 8})]);
        let inputs = [
            (uid, &first),
            (uid, &second),
            (other, &third),
            (uid, &theater),
        ]
        .map(|(uid, archive)| HutaoImport {
            uid,
            archive,
            goals: None,
        });
        db.import_hutao("Hutao", 1, &[], &inputs).unwrap();
        assert_eq!(db.challenge_history_uids().unwrap(), [uid, other]);
        assert_eq!(
            db.challenge_history(uid, "abyss").unwrap(),
            [
                json!({"season": 10, "total_star": 36}),
                json!({"season": 2})
            ]
        );
        assert_eq!(
            db.challenge_history(other, "abyss").unwrap(),
            [json!({"season": 10, "total_star": 13})]
        );
        assert_eq!(
            db.challenge_history(uid, "theater").unwrap(),
            [json!({"season": 10, "medals": 8})]
        );
    }

    #[test]
    fn a_late_archive_error_rolls_back_the_entire_selection() {
        let mut db = Db::open_in_memory().unwrap();
        db.conn
            .execute_batch(
                "CREATE TRIGGER reject_archive BEFORE INSERT ON hutao_archives
             WHEN NEW.kind = 'reject'
             BEGIN SELECT RAISE(ABORT, 'test failure'); END;",
            )
            .unwrap();
        let first = archive("cultivation", 1, Vec::new());
        let rejected = archive("reject", 2, Vec::new());
        let uid = 123_456_789;
        let goals = [json!({"id":"record","kind":"character","key":"Amber"})];
        let input = [
            HutaoImport {
                uid,
                archive: &first,
                goals: Some(&goals),
            },
            HutaoImport {
                uid,
                archive: &rejected,
                goals: None,
            },
        ];
        let batches = [(7, &[wish(1, 400)][..]), (8, &[wish(2, 301)][..])];
        assert!(db.import_hutao("Hutao", 1, &batches, &input).is_err());
        assert!(db.wish_uids().unwrap().is_empty());
        assert!(db.hutao_project_uids().unwrap().is_empty());
        assert!(db.setting(&planner_key(uid)).unwrap().is_none());
        assert!(db.import_hutao("Hutao", 1, &batches, &input[..1]).is_ok());
        assert_eq!(db.wish_uids().unwrap(), [7, 8]);
    }
}

#[derive(Default)]
pub struct HutaoArchive {
    pub kind: &'static str,
    pub source_key: String,
    pub fingerprint: [u8; 32],
    pub name: Option<String>,
    pub first_at: Option<i64>,
    pub last_at: Option<i64>,
    pub entries: Vec<Value>,
}

pub struct HutaoImport<'a> {
    pub uid: u64,
    pub archive: &'a HutaoArchive,
    /// A project has planner goals, while a challenge has a history payload.
    pub goals: Option<&'a [Value]>,
}

#[derive(Debug)]
pub struct HutaoPlanConflict;

impl std::fmt::Display for HutaoPlanConflict {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("the destination planner already has a different target for this goal")
    }
}

impl std::error::Error for HutaoPlanConflict {}

impl Db {
    /// Writes one confirmed selection, returning new record counts in order.
    pub fn import_hutao(
        &mut self,
        source: &str,
        imported_at: i64,
        wishes: &[(u64, &[Wish])],
        archives: &[HutaoImport<'_>],
    ) -> Result<(Vec<usize>, Vec<usize>)> {
        let tx = self.conn.transaction()?;
        let mut counts = Vec::with_capacity(wishes.len());
        for (uid, rows) in wishes {
            counts.push(insert_wishes(&tx, *uid, rows)?);
        }
        let mut inserted = Vec::with_capacity(archives.len());
        {
            let mut statement = tx.prepare(
                "INSERT INTO hutao_archives
                    (kind, source, source_key, fingerprint, name, uid, records, first_at,
                     last_at, imported_at, entries)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT (kind, source_key, fingerprint) DO NOTHING",
            )?;
            for &HutaoImport {
                uid,
                archive,
                goals,
            } in archives
            {
                let was_inserted = statement.execute(params![
                    archive.kind,
                    source,
                    archive.source_key,
                    archive.fingerprint.as_slice(),
                    archive.name,
                    uid,
                    archive.entries.len(),
                    archive.first_at,
                    archive.last_at,
                    imported_at,
                    serde_json::to_string(&archive.entries)?,
                ])? > 0;
                let added = if let Some(goals) = goals {
                    import_project(&tx, uid, archive, goals)?
                } else if was_inserted {
                    archive.entries.len()
                } else {
                    0
                };
                inserted.push(added);
            }
        }
        tx.commit()?;
        Ok((counts, inserted))
    }

    pub fn hutao_project_uids(&self) -> Result<HashMap<String, u64>> {
        let mut statement = self.conn.prepare(
            "SELECT source_key, uid FROM hutao_archives
             WHERE kind = 'cultivation' AND uid IS NOT NULL ORDER BY id",
        )?;
        Ok(statement
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn hutao_planner_uids(&self) -> Result<Vec<u64>> {
        let mut statement = self.conn.prepare(
            "SELECT DISTINCT uid FROM hutao_archives
             WHERE kind = 'cultivation' AND uid IS NOT NULL ORDER BY uid",
        )?;
        Ok(statement
            .query_map([], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    /// Projects saved by versions that only kept archives are applied once
    /// when this account's planner is first read.
    pub fn planner_with_hutao(
        &mut self,
        uid: u64,
        build_goals: impl Fn(&str, &[Value]) -> Vec<Value>,
    ) -> Result<Option<String>> {
        let tx = self.conn.transaction()?;
        let pending = {
            let mut statement = tx.prepare(
                "SELECT project.id, project.source_key, project.entries FROM hutao_archives AS project
                 WHERE project.kind = 'cultivation' AND project.uid = ?1 AND NOT project.planner_applied
                   AND NOT EXISTS (
                     SELECT 1 FROM hutao_archives AS later
                     WHERE later.kind = project.kind AND later.source_key = project.source_key
                       AND later.uid = project.uid AND later.id > project.id
                   ) ORDER BY project.id",
            )?;
            statement
                .query_map([uid], |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for (revision, project, entries) in pending {
            let entries: Vec<Value> = serde_json::from_str(&entries)?;
            append_goals(&tx, uid, &build_goals(&project, &entries), false)?;
            mark_project_applied(&tx, revision)?;
        }
        let saved = tx
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                [planner_key(uid)],
                |row| row.get(0),
            )
            .optional()?;
        tx.commit()?;
        Ok(saved)
    }

    pub fn challenge_history_uids(&self) -> Result<Vec<u64>> {
        let mut statement = self.conn.prepare(
            "SELECT DISTINCT uid FROM hutao_archives
             WHERE kind IN ('abyss', 'theater', 'stygian') AND uid IS NOT NULL ORDER BY uid",
        )?;
        Ok(statement
            .query_map([], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn challenge_history(&self, uid: u64, kind: &str) -> Result<Vec<Value>> {
        let mut statement = self.conn.prepare(
            "WITH seasons AS (
                SELECT entry.value, entry.value ->> '$.season' AS season,
                       row_number() OVER (
                           PARTITION BY entry.value ->> '$.season' ORDER BY archive.id DESC, entry.key DESC
                       ) AS version
                FROM hutao_archives AS archive, json_each(archive.entries) AS entry
                WHERE archive.uid = ?1 AND archive.kind = ?2
                  AND archive.kind IN ('abyss', 'theater', 'stygian')
                  AND json_type(entry.value, '$.season') = 'integer'
             )
             SELECT value FROM seasons WHERE version = 1 ORDER BY season DESC",
        )?;
        statement
            .query_map(params![uid, kind], |row| row.get::<_, String>(0))?
            .map(|row| Ok(serde_json::from_str(&row?)?))
            .collect()
    }
}

fn import_project(
    tx: &Transaction<'_>,
    uid: u64,
    archive: &HutaoArchive,
    goals: &[Value],
) -> Result<usize> {
    let project = &archive.source_key;
    let old_uid: Option<u64> = tx
        .query_row(
            "SELECT uid FROM hutao_archives WHERE kind = 'cultivation' AND source_key = ?1
           AND uid IS NOT NULL AND uid != ?2 ORDER BY id DESC LIMIT 1",
            params![project, uid],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(old_uid) = old_uid {
        move_project_goals(tx, project, old_uid, uid)?;
    }
    tx.execute(
        "UPDATE hutao_archives SET uid = ?1
         WHERE kind = 'cultivation' AND source_key = ?2 AND uid IS NOT ?1",
        params![uid, project],
    )?;
    let (revision, applied): (i64, bool) = tx.query_row(
        "SELECT id, planner_applied FROM hutao_archives
         WHERE kind = 'cultivation' AND source_key = ?1 AND fingerprint = ?2",
        params![project, archive.fingerprint.as_slice()],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    if applied && old_uid.is_none() {
        return Ok(0);
    }
    let added = append_goals(tx, uid, goals, false)?;
    mark_project_applied(tx, revision)?;
    Ok(added)
}

fn mark_project_applied(tx: &Transaction<'_>, revision: i64) -> Result<()> {
    tx.execute(
        "UPDATE hutao_archives SET planner_applied = 1 WHERE id = ?1",
        [revision],
    )?;
    Ok(())
}

fn planner_doc(tx: &Transaction<'_>, uid: u64) -> Result<Value> {
    let saved: Option<String> = tx
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [planner_key(uid)],
            |row| row.get(0),
        )
        .optional()?;
    let Some(saved) = saved else {
        return Ok(json!({ "version": 1, "goals": [] }));
    };
    let mut doc: Value = serde_json::from_str(&saved)?;
    doc.as_object_mut()
        .context("invalid saved planner")?
        .entry("goals")
        .or_insert_with(|| json!([]));
    Ok(doc)
}

fn planner_goals(doc: &mut Value) -> Result<&mut Vec<Value>> {
    doc["goals"]
        .as_array_mut()
        .context("invalid saved planner goals")
}

fn write_planner(tx: &Transaction<'_>, uid: u64, doc: &Value) -> Result<()> {
    tx.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![planner_key(uid), serde_json::to_string(doc)?],
    )?;
    Ok(())
}

fn same_goal(a: &Value, b: &Value) -> bool {
    a["id"] == b["id"]
        || (a["kind"] == b["kind"]
            && a["key"] == b["key"]
            && (a["kind"] != "weapon"
                || (a["guid"].is_null()
                    && a["wielder"].is_null()
                    && b["guid"].is_null()
                    && b["wielder"].is_null())))
}

fn append_goals(
    tx: &Transaction<'_>,
    uid: u64,
    incoming: &[Value],
    moving_project: bool,
) -> Result<usize> {
    if incoming.is_empty() {
        return Ok(0);
    }
    let mut doc = planner_doc(tx, uid)?;
    let goals = planner_goals(&mut doc)?;
    let before = goals.len();
    for goal in incoming {
        if let Some(saved) = goals.iter().find(|saved| same_goal(saved, goal)) {
            if moving_project && saved["to"] != goal["to"] {
                return Err(HutaoPlanConflict.into());
            }
        } else {
            goals.push(goal.clone());
        }
    }
    let added = goals.len() - before;
    if added > 0 {
        write_planner(tx, uid, &doc)?;
    }
    Ok(added)
}

fn move_project_goals(tx: &Transaction<'_>, project: &str, from: u64, to: u64) -> Result<()> {
    let prefix = hutao_goal_prefix(project);
    let mut doc = planner_doc(tx, from)?;
    let goals = planner_goals(&mut doc)?;
    let mut moved = Vec::new();
    goals.retain(|goal| {
        if goal["id"]
            .as_str()
            .is_some_and(|id| id.starts_with(&prefix))
        {
            moved.push(goal.clone());
            false
        } else {
            true
        }
    });
    if !moved.is_empty() {
        append_goals(tx, to, &moved, true)?;
        write_planner(tx, from, &doc)?;
    }
    Ok(())
}
