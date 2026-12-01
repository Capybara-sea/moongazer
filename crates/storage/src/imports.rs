// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! What an import brings besides wishes: each challenge season an account
//! has a record of, and planner goals, added as the user would add them.

use anyhow::{Context, Result};
use rusqlite::{OptionalExtension, Transaction, params};
use serde_json::{Value, json};

use crate::wishes::insert_wishes;
use crate::{Db, Wish};

pub(super) fn create_challenge_seasons(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "
        CREATE TABLE challenge_seasons (
            uid INTEGER NOT NULL,
            -- abyss, theater or stygian.
            kind TEXT NOT NULL,
            -- The game's schedule id.
            season INTEGER NOT NULL,
            -- Where the record came from, such as Hutao.
            source TEXT NOT NULL,
            -- Unix milliseconds.
            updated_at INTEGER NOT NULL,
            -- The season's record as JSON.
            data TEXT NOT NULL,
            PRIMARY KEY (uid, kind, season)
        ) WITHOUT ROWID;
        ",
    )?;
    Ok(())
}

pub fn planner_key(uid: u64) -> String {
    format!("planner:{uid}")
}

/// One kind of challenge's seasons for an account, each with its `season`.
pub struct ChallengeSeasons<'a> {
    pub uid: u64,
    pub kind: &'static str,
    pub seasons: &'a [Value],
}

/// Planner goals for an account, without ids.
pub struct PlannerGoals<'a> {
    pub uid: u64,
    pub goals: &'a [Value],
}

/// How many were new in each part of an import, in the order given.
pub struct Imported {
    pub wishes: Vec<usize>,
    /// New or changed seasons.
    pub seasons: Vec<usize>,
    pub goals: Vec<usize>,
}

impl Db {
    /// Writes one confirmed import in one transaction. A season already kept
    /// is replaced by the newer record; a goal for a character, or an unequipped
    /// weapon, the plan already has is left out.
    pub fn import_selection(
        &mut self,
        source: &str,
        imported_at: i64,
        wishes: &[(u64, &[Wish])],
        seasons: &[ChallengeSeasons<'_>],
        goals: &[PlannerGoals<'_>],
    ) -> Result<Imported> {
        let tx = self.conn.transaction()?;
        let mut counts = Imported {
            wishes: Vec::with_capacity(wishes.len()),
            seasons: Vec::with_capacity(seasons.len()),
            goals: Vec::with_capacity(goals.len()),
        };
        for (uid, rows) in wishes {
            counts.wishes.push(insert_wishes(&tx, *uid, rows)?);
        }
        {
            let mut upsert = tx.prepare(
                "INSERT INTO challenge_seasons (uid, kind, season, source, updated_at, data)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT (uid, kind, season) DO UPDATE SET
                     source = excluded.source, updated_at = excluded.updated_at,
                     data = excluded.data
                 WHERE data != excluded.data",
            )?;
            for group in seasons {
                let mut changed = 0;
                for record in group.seasons {
                    let season = record["season"]
                        .as_u64()
                        .context("a season without its id")?;
                    changed += upsert.execute(params![
                        group.uid,
                        group.kind,
                        season,
                        source,
                        imported_at,
                        serde_json::to_string(record)?,
                    ])?;
                }
                counts.seasons.push(changed);
            }
        }
        let mut next = 0;
        for group in goals {
            counts.goals.push(append_goals(
                &tx,
                group.uid,
                group.goals,
                imported_at,
                &mut next,
            )?);
        }
        tx.commit()?;
        Ok(counts)
    }

    /// Accounts with a plan, imported or made here.
    pub fn planner_uids(&self) -> Result<Vec<u64>> {
        let mut statement = self.conn.prepare(
            "SELECT CAST(substr(key, 9) AS INTEGER) FROM settings
             WHERE key LIKE 'planner:%' ORDER BY 1",
        )?;
        Ok(statement
            .query_map([], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn challenge_history_uids(&self) -> Result<Vec<u64>> {
        let mut statement = self
            .conn
            .prepare("SELECT DISTINCT uid FROM challenge_seasons ORDER BY uid")?;
        Ok(statement
            .query_map([], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    /// The account's seasons of one kind, newest first.
    pub fn challenge_history(&self, uid: u64, kind: &str) -> Result<Vec<Value>> {
        let mut statement = self.conn.prepare(
            "SELECT data FROM challenge_seasons WHERE uid = ?1 AND kind = ?2
             ORDER BY season DESC",
        )?;
        statement
            .query_map(params![uid, kind], |row| row.get::<_, String>(0))?
            .map(|row| Ok(serde_json::from_str(&row?)?))
            .collect()
    }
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

/// The same target: a character, or a weapon not tied to one copy or wielder.
fn same_goal(a: &Value, b: &Value) -> bool {
    a["kind"] == b["kind"]
        && a["key"] == b["key"]
        && (a["kind"] != "weapon"
            || [a, b]
                .iter()
                .all(|goal| goal["guid"].is_null() && goal["wielder"].is_null()))
}

/// Adds the goals the plan has no target for, each given an id; how many.
fn append_goals(
    tx: &Transaction<'_>,
    uid: u64,
    incoming: &[Value],
    imported_at: i64,
    next: &mut usize,
) -> Result<usize> {
    let mut doc = planner_doc(tx, uid)?;
    let goals = doc["goals"]
        .as_array_mut()
        .context("invalid saved planner goals")?;
    let before = goals.len();
    for goal in incoming {
        if goals.iter().any(|saved| same_goal(saved, goal)) {
            continue;
        }
        let mut goal = goal.clone();
        // Ids only need to differ within a plan: the import's time and order do.
        goal["id"] = json!(format!("{imported_at:x}-{next}"));
        *next += 1;
        goals.push(goal);
    }
    let added = goals.len() - before;
    if added > 0 {
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            params![planner_key(uid), serde_json::to_string(&doc)?],
        )?;
    }
    Ok(added)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, reason = "fixture setup and test assertions")]

    use super::*;

    fn wish(id: u64) -> Wish {
        Wish {
            id,
            gacha_type: 301,
            item_id: 100,
            name: String::new(),
            item_type: String::new(),
            time: 0,
        }
    }

    fn plan(db: &Db, uid: u64) -> Value {
        serde_json::from_str(&db.setting(&planner_key(uid)).unwrap().unwrap()).unwrap()
    }

    #[test]
    fn a_season_is_kept_once_and_replaced_by_a_changed_record() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        let first = [
            json!({"season": 2}),
            json!({"season": 10, "total_star": 30}),
        ];
        let seasons = |records| {
            [ChallengeSeasons {
                uid,
                kind: "abyss",
                seasons: records,
            }]
        };
        let imported = db
            .import_selection("Hutao", 1, &[], &seasons(&first), &[])
            .unwrap();
        assert_eq!(imported.seasons, [2]);
        let again = db
            .import_selection("Hutao", 2, &[], &seasons(&first), &[])
            .unwrap();
        assert_eq!(again.seasons, [0]);
        let newer = [json!({"season": 10, "total_star": 36})];
        assert_eq!(
            db.import_selection("Hutao", 3, &[], &seasons(&newer), &[])
                .unwrap()
                .seasons,
            [1]
        );
        assert_eq!(
            db.challenge_history(uid, "abyss").unwrap(),
            [
                json!({"season": 10, "total_star": 36}),
                json!({"season": 2})
            ]
        );
        assert!(db.challenge_history(uid, "theater").unwrap().is_empty());
        assert_eq!(db.challenge_history_uids().unwrap(), [uid]);
    }

    #[test]
    fn imported_goals_join_the_plan_and_skip_targets_it_has() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 123_456_789;
        db.set_setting(
            &planner_key(uid),
            r#"{"version":1,"focus":"ready","goals":[{"id":"mine","kind":"character","key":"Amber","to":{"stage":{"level":80,"phase":5}}}]}"#,
        )
        .unwrap();
        let goals = [
            json!({"kind":"character","key":"Amber","to":{"stage":{"level":90,"phase":6}}}),
            json!({"kind":"weapon","key":"HarbingerOfDawn","to":{"level":40,"phase":1}}),
        ];
        let input = [PlannerGoals { uid, goals: &goals }];
        assert_eq!(
            db.import_selection("Hutao", 1, &[], &[], &input)
                .unwrap()
                .goals,
            [1]
        );
        assert_eq!(
            db.import_selection("Hutao", 2, &[], &[], &input)
                .unwrap()
                .goals,
            [0]
        );
        let saved = plan(&db, uid);
        assert_eq!(saved["focus"], "ready");
        assert_eq!(saved["goals"][0]["to"]["stage"]["level"], 80);
        assert_eq!(saved["goals"][1]["key"], "HarbingerOfDawn");
        assert_eq!(saved["goals"][1]["id"], "1-0");
        assert_eq!(db.planner_uids().unwrap(), [uid]);
    }

    #[test]
    fn a_late_error_rolls_back_the_entire_import() {
        let mut db = Db::open_in_memory().unwrap();
        db.conn
            .execute_batch(
                "CREATE TRIGGER reject BEFORE INSERT ON challenge_seasons
                 WHEN NEW.kind = 'reject'
                 BEGIN SELECT RAISE(ABORT, 'test failure'); END;",
            )
            .unwrap();
        let uid = 123_456_789;
        let goals = [json!({"kind":"character","key":"Amber"})];
        let records = [json!({"season": 1})];
        let seasons = [ChallengeSeasons {
            uid,
            kind: "reject",
            seasons: &records,
        }];
        let wishes = [(7, &[wish(1)][..])];
        let input = [PlannerGoals { uid, goals: &goals }];
        assert!(
            db.import_selection("Hutao", 1, &wishes, &seasons, &input)
                .is_err()
        );
        assert!(db.wish_uids().unwrap().is_empty());
        assert!(db.setting(&planner_key(uid)).unwrap().is_none());
        assert!(
            db.import_selection("Hutao", 1, &wishes, &[], &input)
                .is_ok()
        );
        assert_eq!(db.wish_uids().unwrap(), [7]);
    }
}
