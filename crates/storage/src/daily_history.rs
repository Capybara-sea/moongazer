// SPDX-License-Identifier: MIT

use account::delta::{self, Change};
use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde_json::Value;

use super::{compress, decompress};

const DAY: i64 = 86_400_000;
const SHIFT: i64 = 14_400_000;

/// 04:00 UTC+08:00 is 20:00 UTC on the preceding calendar date.
pub fn game_day_start(at: i64) -> i64 {
    (at.saturating_add(SHIFT))
        .div_euclid(DAY)
        .saturating_mul(DAY)
        .saturating_sub(SHIFT)
}

pub(super) fn init(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS game_day_patches (
            snapshot_id INTEGER PRIMARY KEY,
            anchor_id INTEGER NOT NULL,
            changes BLOB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS game_day_patches_anchor ON game_day_patches(anchor_id);
        CREATE TRIGGER IF NOT EXISTS game_day_patch_deleted AFTER DELETE ON snapshots
        BEGIN DELETE FROM game_day_patches WHERE snapshot_id=old.id; END;",
    )?;
    Ok(())
}

fn patch(old: &Value, new: &Value) -> Result<Vec<u8>> {
    let mut changes = delta::diff(old, new);
    if old.get("timestamp") != new.get("timestamp") {
        changes.push(Change {
            path: vec!["timestamp".into()],
            before: old.get("timestamp").cloned(),
            after: new.get("timestamp").cloned(),
            key: None,
        });
    }
    compress(&serde_json::to_vec(&changes)?)
}

pub(super) fn restore(conn: &Connection, id: i64) -> Result<Option<Vec<u8>>> {
    let row = conn
        .prepare(
            "SELECT s.raw, a.raw, p.changes FROM snapshots s
         LEFT JOIN game_day_patches p ON p.snapshot_id=s.id
         LEFT JOIN snapshots a ON a.id=p.anchor_id WHERE s.id=?1",
        )?
        .query_row([id], |row| {
            Ok((
                row.get::<_, Option<Vec<u8>>>(0)?,
                row.get::<_, Option<Vec<u8>>>(1)?,
                row.get::<_, Option<Vec<u8>>>(2)?,
            ))
        })
        .optional()?;
    match row {
        Some((Some(raw), _, _)) => Ok(Some(decompress(&raw)?)),
        Some((None, Some(raw), Some(changes))) => {
            let mut value: Value = serde_json::from_slice(&decompress(&raw)?)?;
            let changes: Vec<Change> = serde_json::from_slice(&decompress(&changes)?)?;
            delta::apply(&mut value, &changes).context("rebuilding a game-day snapshot")?;
            Ok(Some(serde_json::to_vec(&value)?))
        }
        _ => Ok(None),
    }
}

fn dependent_ids(conn: &Connection, anchor: i64) -> Result<Vec<i64>> {
    let mut query = conn.prepare(
        "SELECT s.id FROM game_day_patches p JOIN snapshots s ON s.id=p.snapshot_id
         WHERE p.anchor_id=?1 ORDER BY s.taken_at, s.id",
    )?;
    let ids = query.query_map([anchor], |row| row.get(0))?;
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

fn store_patch(tx: &Transaction<'_>, id: i64, anchor: i64, old: &Value, new: &Value) -> Result<()> {
    let changes = patch(old, new)?;
    tx.execute(
        "INSERT OR REPLACE INTO game_day_patches VALUES (?1,?2,?3)",
        params![id, anchor, changes],
    )?;
    tx.execute("UPDATE snapshots SET raw=NULL WHERE id=?1", [id])?;
    Ok(())
}

pub(super) fn compact(tx: &Transaction<'_>, id: i64, uid: u64, at: i64, doc: &Value) -> Result<()> {
    let start = game_day_start(at);
    let anchor = tx
        .query_row(
            "SELECT id, taken_at, raw FROM snapshots WHERE uid=?1 AND id<>?2 AND raw IS NOT NULL
         AND taken_at>=?3 AND taken_at<?4 ORDER BY taken_at,id LIMIT 1",
            params![uid, id, start, start.saturating_add(DAY)],
            |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, Vec<u8>>(2)?,
                ))
            },
        )
        .optional()?;
    let Some((anchor_id, anchor_at, raw)) = anchor else {
        return Ok(());
    };
    let anchor: Value = serde_json::from_slice(&decompress(&raw)?)?;
    if (anchor_at, anchor_id) < (at, id) {
        return store_patch(tx, id, anchor_id, &anchor, doc);
    }

    // A backdated import becomes the day's new first snapshot. Read each
    // dependent before replacing its anchor.
    for child in dependent_ids(tx, anchor_id)? {
        let raw = restore(tx, child)?.context("missing child of a game-day snapshot")?;
        let value = serde_json::from_slice(&raw)?;
        store_patch(tx, child, id, doc, &value)?;
    }
    store_patch(tx, anchor_id, id, doc, &anchor)
}

pub(super) fn before_delete(tx: &Transaction<'_>, id: i64) -> Result<()> {
    let children = dependent_ids(tx, id)?;
    let Some((&next, rest)) = children.split_first() else {
        return Ok(());
    };
    let raw = restore(tx, next)?.context("missing successor to a game-day snapshot")?;
    let anchor = serde_json::from_slice(&raw)?;
    tx.execute(
        "UPDATE snapshots SET raw=?1 WHERE id=?2",
        params![compress(&raw)?, next],
    )?;
    tx.execute("DELETE FROM game_day_patches WHERE snapshot_id=?1", [next])?;
    for &child in rest {
        let raw = restore(tx, child)?.context("missing child of a game-day snapshot")?;
        let value = serde_json::from_slice(&raw)?;
        store_patch(tx, child, next, &anchor, &value)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Check, Db, Outcome};
    use serde_json::json;

    #[test]
    fn game_day_keeps_an_anchor_and_rebases_when_history_changes() {
        let mut db = Db::open_in_memory().unwrap();
        db.enable_game_day_history();
        let start = 1_796_155_200_000;
        let doc = |at, amount| {
            json!({
                "format":"GOOD", "version":3, "leyline":true, "timestamp":at,
                "gi_player":{"uid":100000001}, "materials":{"Mora":amount},
            })
        };
        let first = doc(start + 1, 10);
        let later = doc(start + 10, 20);
        let next_day = doc(start + DAY, 30);
        let inserted = doc(start, 40);
        let save = |db: &mut Db, value: &Value| {
            let export = account::from_value(value.clone()).unwrap();
            let at = export.taken_at().unwrap();
            match db
                .import(
                    &export,
                    &serde_json::to_vec(value).unwrap(),
                    at,
                    at,
                    Check::Confirmed,
                    None,
                )
                .unwrap()
            {
                Outcome::Saved { snapshot } => {
                    assert!(snapshot.has_raw);
                    snapshot.id
                }
                _ => panic!("expected a new snapshot"),
            }
        };
        let first_id = save(&mut db, &first);
        let later_id = save(&mut db, &later);
        let next_id = save(&mut db, &next_day);
        let inserted_id = save(&mut db, &inserted);
        let actual =
            |db: &Db, id| serde_json::from_slice::<Value>(&db.raw(id).unwrap().unwrap()).unwrap();
        assert_eq!(actual(&db, first_id), first);
        assert_eq!(actual(&db, later_id), later);
        assert_eq!(actual(&db, next_id), next_day);
        assert_eq!(
            db.conn
                .query_row(
                    "SELECT COUNT(*) FROM snapshots WHERE raw IS NOT NULL",
                    [],
                    |r| r.get::<_, i64>(0)
                )
                .unwrap(),
            2
        );
        db.delete(inserted_id).unwrap();
        assert_eq!(actual(&db, first_id), first);
        assert_eq!(actual(&db, later_id), later);
        db.delete(first_id).unwrap();
        assert_eq!(actual(&db, later_id), later);
        assert_eq!(actual(&db, next_id), next_day);
    }
}
