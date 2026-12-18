// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Wishes as auto sync sees them made, kept until the official records of
//! them come. The game's reply to a wish has no record id, so they are kept
//! apart from the history and never exported.

use std::collections::HashSet;

use anyhow::Result;
use rusqlite::{Transaction, params};

use super::Db;

/// How far a wish's time may be from its official record's: one is when the
/// server sent its reply, the other when the server made the record.
const SLACK_MS: i64 = 10_000;

pub(super) fn create_live_wishes(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "
        CREATE TABLE live_wishes (
            uid INTEGER NOT NULL,
            -- Unix milliseconds, the same for the items of one wish.
            time INTEGER NOT NULL,
            gacha_type INTEGER NOT NULL,
            -- The item's place in its wish, from 0.
            place INTEGER NOT NULL,
            item_id INTEGER NOT NULL,
            -- Whether the game said Capturing Radiance came in this wish.
            radiance INTEGER NOT NULL,
            PRIMARY KEY (uid, time, gacha_type, place)
        ) WITHOUT ROWID;
        -- As live_wishes.radiance: the official history does not tell.
        ALTER TABLE wishes ADD COLUMN radiance INTEGER NOT NULL DEFAULT 0;
        ",
    )?;
    Ok(())
}

/// One wish, of 1 or 10 items.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LiveWish {
    pub time: i64,
    pub gacha_type: u32,
    /// In the order they came.
    pub items: Vec<u32>,
    pub radiance: bool,
}

/// One item of a wish.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LiveItem {
    pub time: i64,
    pub gacha_type: u32,
    pub place: u32,
    pub item_id: u32,
    pub radiance: bool,
}

impl Db {
    /// Adds a wish seen made; one already there is left as it is.
    pub fn add_live_wish(&mut self, uid: u64, wish: &LiveWish) -> Result<()> {
        let tx = self.conn.transaction()?;
        for (place, item) in wish.items.iter().enumerate() {
            tx.execute(
                "INSERT INTO live_wishes (uid, time, gacha_type, place, item_id, radiance)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT DO NOTHING",
                params![uid, wish.time, wish.gacha_type, place, item, wish.radiance],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// The account's wishes without an official record yet, oldest first.
    pub fn live_wishes(&self, uid: u64) -> Result<Vec<LiveItem>> {
        items(&self.conn, uid)
    }

    /// Each account's wishes without an official record made from `since` on:
    /// its UID, how many and when the oldest was made.
    pub fn waiting_wishes(&self, since: i64) -> Result<Vec<(u64, usize, i64)>> {
        Ok(self
            .conn
            .prepare(
                "SELECT uid, COUNT(*), min(time) FROM live_wishes
                 WHERE time >= ?1 GROUP BY uid",
            )?
            .query_map([since], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
            .collect::<rusqlite::Result<_>>()?)
    }

    /// The ids of the account's records whose wish had Capturing Radiance.
    pub fn radiance_wishes(&self, uid: u64) -> Result<Vec<u64>> {
        Ok(self
            .conn
            .prepare("SELECT id FROM wishes WHERE uid = ?1 AND radiance ORDER BY id")?
            .query_map([uid], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }
}

fn items(conn: &rusqlite::Connection, uid: u64) -> Result<Vec<LiveItem>> {
    Ok(conn
        .prepare(
            "SELECT time, gacha_type, place, item_id, radiance FROM live_wishes
             WHERE uid = ?1 ORDER BY time, gacha_type, place",
        )?
        .query_map([uid], |row| {
            Ok(LiveItem {
                time: row.get(0)?,
                gacha_type: row.get(1)?,
                place: row.get(2)?,
                item_id: row.get(3)?,
                radiance: row.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// Drops the wishes the official records cover by now: those with a record of
/// their own (the same pool and item, about the same time), which learns
/// whether it was Capturing Radiance, and those older than their pool's newest
/// record, as a pool's history is read without gaps.
pub(super) fn drop_recorded(tx: &Transaction<'_>, uid: u64) -> Result<()> {
    let mut records = tx.prepare(
        "SELECT id FROM wishes
         WHERE uid = ?1 AND item_id = ?2 AND abs(time - ?3) <= ?5
           AND (gacha_type = ?4 OR (?4 IN (301, 400) AND gacha_type IN (301, 400)))
         ORDER BY abs(time - ?3), id",
    )?;
    let mut newest = tx.prepare(
        "SELECT max(time) FROM wishes
         WHERE uid = ?1
           AND (gacha_type = ?2 OR (?2 IN (301, 400) AND gacha_type IN (301, 400)))",
    )?;
    let mut taken = HashSet::new();
    for live in items(tx, uid)? {
        let record = records
            .query_map(
                params![uid, live.item_id, live.time, live.gacha_type, SLACK_MS],
                |row| row.get::<_, u64>(0),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?
            .into_iter()
            .find(|id| !taken.contains(id));
        if let Some(id) = record {
            taken.insert(id);
            if live.radiance {
                tx.execute(
                    "UPDATE wishes SET radiance = 1 WHERE uid = ?1 AND id = ?2",
                    params![uid, id],
                )?;
            }
        } else {
            let newest: Option<i64> =
                newest.query_row(params![uid, live.gacha_type], |row| row.get(0))?;
            if newest.is_none_or(|newest| live.time >= newest - SLACK_MS) {
                continue;
            }
        }
        tx.execute(
            "DELETE FROM live_wishes
             WHERE uid = ?1 AND time = ?2 AND gacha_type = ?3 AND place = ?4",
            params![uid, live.time, live.gacha_type, live.place],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Wish;

    const T: i64 = 1_797_392_365_000;

    fn live(time: i64, gacha_type: u32, items: &[u32], radiance: bool) -> LiveWish {
        LiveWish {
            time,
            gacha_type,
            items: items.to_vec(),
            radiance,
        }
    }

    fn record(id: u64, gacha_type: u32, item_id: u32, time: i64) -> Wish {
        Wish {
            id,
            gacha_type,
            item_id,
            name: String::new(),
            item_type: String::new(),
            time,
        }
    }

    /// The items left, each its time from `T` in seconds and its id.
    fn left(db: &Db) -> Vec<(i64, u32)> {
        let items = db.live_wishes(1).unwrap();
        items
            .iter()
            .map(|item| ((item.time - T) / 1000, item.item_id))
            .collect()
    }

    #[test]
    fn a_wish_is_kept_once_in_its_order() {
        let mut db = Db::open_in_memory().unwrap();
        let wish = live(T, 301, &[11_301, 13_303, 11_301], false);
        db.add_live_wish(1, &wish).unwrap();
        db.add_live_wish(1, &wish).unwrap();
        assert_eq!(left(&db), [(0, 11_301), (0, 13_303), (0, 11_301)]);
        assert!(db.live_wishes(2).unwrap().is_empty());
        assert_eq!(db.wish_count(1).unwrap(), 0);
        db.add_live_wish(1, &live(T + 5_000, 200, &[11_301], false))
            .unwrap();
        assert_eq!(db.waiting_wishes(T).unwrap(), [(1, 4, T)]);
        assert_eq!(db.waiting_wishes(T + 1).unwrap(), [(1, 1, T + 5_000)]);
    }

    #[test]
    fn official_records_replace_the_wishes_they_are_of() {
        let mut db = Db::open_in_memory().unwrap();
        db.add_live_wish(1, &live(T, 301, &[11_301, 10_000_089], true))
            .unwrap();
        // Seconds later, and not in the history yet.
        db.add_live_wish(1, &live(T + 4_000, 400, &[11_301], false))
            .unwrap();
        db.add_live_wish(1, &live(T, 302, &[11_301], false))
            .unwrap();
        db.add_read_wishes(
            1,
            &[
                record(1, 301, 11_301, T - 1_000),
                record(2, 301, 10_000_089, T - 1_000),
            ],
        )
        .unwrap();
        assert_eq!(left(&db), [(0, 11_301), (4, 11_301)]);
        assert_eq!(db.radiance_wishes(1).unwrap(), [1, 2]);
    }

    #[test]
    fn a_wish_older_than_its_pools_newest_record_goes() {
        let mut db = Db::open_in_memory().unwrap();
        for (time, gacha_type) in [(T, 301), (T, 302), (T + 60_000, 301)] {
            db.add_live_wish(1, &live(time, gacha_type, &[11_301], false))
                .unwrap();
        }
        db.add_wishes(1, &[record(1, 400, 13_303, T + 30_000)])
            .unwrap();
        assert_eq!(left(&db), [(0, 11_301), (60, 11_301)]);
        assert_eq!(db.live_wishes(1).unwrap()[0].gacha_type, 302);
    }

    #[test]
    fn they_go_with_the_archive_and_with_the_account() {
        let mut db = Db::open_in_memory().unwrap();
        for uid in [1, 2, 3] {
            db.add_live_wish(uid, &live(T, 301, &[11_301], false))
                .unwrap();
        }
        // An archive of live wishes alone.
        assert!(db.delete_wish_archive(1, &[], &[]).unwrap());
        assert!(!db.delete_wish_archive(1, &[], &[]).unwrap());
        db.delete_account(Some(2), &[], &[]).unwrap();
        for (uid, count) in [(1, 0), (2, 0), (3, 1)] {
            assert_eq!(db.live_wishes(uid).unwrap().len(), count);
        }
    }
}
