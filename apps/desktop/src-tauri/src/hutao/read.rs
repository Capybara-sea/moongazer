// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, FixedOffset};
use rusqlite::{Connection, Row};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::{
    Data, Dataset, DatasetSummary, Diagnostic, ImportError, ItemMeta, Kind, Prepared, payload,
    valid_uid,
};
use crate::wishes::GACHA_TYPES;
use storage::{HutaoArchive, Wish};

pub(super) fn read(
    db: &Connection,
    items: &HashMap<u32, ItemMeta>,
) -> Result<Prepared, ImportError> {
    let tables: Vec<String> = db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table'")
        .and_then(|mut stmt| stmt.query_map([], |row| row.get(0))?.collect())
        .map_err(|_| ImportError::InvalidDatabase)?;
    let (mut prepared, mut found) = (Prepared::default(), false);
    let mut add =
        |kind, required: &[&str], read: &mut dyn FnMut() -> rusqlite::Result<ReadData>| {
            if required
                .iter()
                .any(|name| !tables.iter().any(|table| table == name))
            {
                prepared.diagnostics.push(Diagnostic {
                    kind,
                    unavailable: true,
                    skipped: 0,
                });
                return;
            }
            match read() {
                Ok((items, skipped)) => {
                    found = true;
                    let start = prepared.datasets.len();
                    prepared.datasets.extend(items.into_iter().enumerate().map(
                        |(index, mut item)| {
                            item.summary.id = start + index;
                            item
                        },
                    ));
                    if skipped > 0 {
                        prepared.diagnostics.push(Diagnostic {
                            kind,
                            unavailable: false,
                            skipped,
                        });
                    }
                }
                Err(_) => prepared.diagnostics.push(Diagnostic {
                    kind,
                    unavailable: true,
                    skipped: 0,
                }),
            }
        };
    add(
        Kind::Wishes,
        &["gacha_archives", "gacha_items"],
        &mut || wishes(db, items),
    );
    add(Kind::Cultivation, &["cultivate_projects"], &mut || {
        cultivation(db, &tables)
    });
    for (kind, table, column) in [
        (Kind::Abyss, "spiral_abysses", "SpiralAbyss"),
        (Kind::Theater, "role_combats", "RoleCombatData"),
        (Kind::Stygian, "hard_challenges", "HardChallengeData"),
    ] {
        add(kind, &[table], &mut || history(db, kind, table, column));
    }
    if !found {
        return Err(ImportError::UnsupportedDatabase);
    }
    if tables.iter().any(|t| t == "cultivate_projects")
        && ["cultivate_entries", "cultivate_entry_level_informations"]
            .iter()
            .any(|name| !tables.iter().any(|table| table == name))
        && !prepared
            .diagnostics
            .iter()
            .any(|diag| matches!(diag.kind, Kind::Cultivation) && diag.unavailable)
    {
        prepared.diagnostics.push(Diagnostic {
            kind: Kind::Cultivation,
            unavailable: true,
            skipped: 0,
        });
    }
    Ok(prepared)
}

type ReadData = (Vec<Dataset>, usize);

#[derive(Default)]
struct Dates {
    first: Option<i64>,
    last: Option<i64>,
}

impl Dates {
    fn include(&mut self, at: Option<i64>) {
        if let Some(at) = at {
            self.first = Some(self.first.map_or(at, |first| first.min(at)));
            self.last = Some(self.last.map_or(at, |last| last.max(at)));
        }
    }
}

fn dataset_summary(
    kind: Kind,
    name: Option<String>,
    uid: Option<u64>,
    records: usize,
    skipped: usize,
    dates: Dates,
) -> DatasetSummary {
    DatasetSummary {
        id: 0,
        kind,
        name,
        uid,
        records,
        skipped,
        unknown_items: 0,
        first_at: dates.first,
        last_at: dates.last,
    }
}

fn rows(
    db: &Connection,
    sql: &str,
    mut f: impl FnMut(&Row<'_>) -> rusqlite::Result<()>,
) -> rusqlite::Result<usize> {
    let mut statement = db.prepare(sql)?;
    let mut cursor = statement.query([])?;
    let mut skipped = 0;
    while let Some(row) = cursor.next()? {
        skipped += usize::from(f(row).is_err());
    }
    Ok(skipped)
}

fn uid(text: &str) -> Option<u64> {
    if !(9..=10).contains(&text.len())
        || text.starts_with('0')
        || !text.bytes().all(|digit| digit.is_ascii_digit())
    {
        return None;
    }
    let uid = text.parse().ok()?;
    valid_uid(uid).then_some(uid)
}

fn time(text: &str) -> Option<i64> {
    DateTime::<FixedOffset>::parse_from_str(text, "%Y-%m-%d %H:%M:%S%.f%:z")
        .or_else(|_| DateTime::parse_from_rfc3339(text))
        .ok()
        .map(|value| value.timestamp_millis())
}

fn invalid() -> rusqlite::Error {
    rusqlite::Error::InvalidQuery
}

#[derive(Default)]
struct WishGroup {
    entries: Vec<Wish>,
    skipped: usize,
    dates: Dates,
    unknown: usize,
}

fn wishes(db: &Connection, items: &HashMap<u32, ItemMeta>) -> rusqlite::Result<ReadData> {
    let mut archive_uids = HashMap::new();
    let mut groups = BTreeMap::<u64, WishGroup>::new();
    let mut skipped = rows(db, "SELECT InnerId, Uid FROM gacha_archives", |row| {
        let key: String = row.get(0)?;
        let uid = uid(&row.get::<_, String>(1)?).ok_or_else(invalid)?;
        archive_uids.insert(key, uid);
        groups.entry(uid).or_default();
        Ok(())
    })?;
    skipped += rows(
        db,
        "SELECT ArchiveId, Id, GachaType, ItemId, Time
         FROM gacha_items ORDER BY Id, ArchiveId, InnerId",
        |row| {
            let key: String = row.get(0)?;
            let uid = *archive_uids.get(&key).ok_or_else(invalid)?;
            let group = groups.entry(uid).or_default();
            match wish(row, items) {
                Ok(wish) => {
                    group.dates.include(Some(wish.time));
                    group.unknown += usize::from(wish.rank == 0);
                    group.entries.push(wish);
                }
                Err(_) => group.skipped += 1,
            }
            Ok(())
        },
    )?;
    let datasets = groups
        .into_iter()
        .map(|(uid, group)| {
            let mut summary = dataset_summary(
                Kind::Wishes,
                None,
                Some(uid),
                group.entries.len(),
                group.skipped,
                group.dates,
            );
            summary.unknown_items = group.unknown;
            Dataset {
                summary,
                data: Data::Wishes(group.entries),
            }
        })
        .collect();
    Ok((datasets, skipped))
}

fn wish(row: &Row<'_>, items: &HashMap<u32, ItemMeta>) -> rusqlite::Result<Wish> {
    let id: u64 = row.get(1)?;
    let gacha_type: u32 = row.get(2)?;
    if id == 0 || !GACHA_TYPES.contains(&gacha_type) {
        return Err(invalid());
    }
    let item_id = row.get(3)?;
    let (name, item_type, rank) = items.get(&item_id).map_or_else(
        || (String::new(), String::new(), 0),
        |item| (item.name.clone(), item.item_type.clone(), item.rank),
    );
    Ok(Wish {
        id,
        gacha_type,
        item_id,
        name,
        item_type,
        rank,
        time: time(&row.get::<_, String>(4)?).ok_or_else(invalid)?,
    })
}

#[derive(Default)]
struct Archive {
    name: Option<String>,
    uid: Option<u64>,
    dates: Dates,
    entries: Vec<Value>,
    skipped: usize,
}

impl Archive {
    fn finish(self, kind: Kind, key: String) -> Dataset {
        let summary = dataset_summary(
            kind,
            self.name.clone(),
            self.uid,
            self.entries.len(),
            self.skipped,
            self.dates,
        );
        // The row queries all have stable ordering. The source location and
        // time of import do not change the content of an archive.
        let mut fingerprint = Sha256::new();
        fingerprint.update(self.name.as_deref().unwrap_or("").as_bytes());
        fingerprint.update([0]);
        for entry in &self.entries {
            fingerprint.update(entry.to_string().as_bytes());
            fingerprint.update([0]);
        }
        Dataset {
            data: Data::History(HutaoArchive {
                kind: kind.name(),
                source_key: key,
                fingerprint: fingerprint.finalize().into(),
                name: self.name,
                first_at: summary.first_at,
                last_at: summary.last_at,
                entries: self.entries,
            }),
            summary,
        }
    }
}

type Archives = BTreeMap<String, Archive>;

fn finish(kind: Kind, groups: Archives, skipped: usize) -> ReadData {
    (
        groups
            .into_iter()
            .map(|(key, group)| group.finish(kind, key))
            .collect(),
        skipped,
    )
}

const LEVEL_KEYS: [&str; 12] = [
    "avatar_level_from",
    "avatar_level_to",
    "skill_a_level_from",
    "skill_a_level_to",
    "skill_e_level_from",
    "skill_e_level_to",
    "skill_q_level_from",
    "skill_q_level_to",
    "weapon_level_from",
    "weapon_level_to",
    "avatar_is_promoting",
    "weapon_is_promoting",
];

fn cultivation(db: &Connection, tables: &[String]) -> rusqlite::Result<ReadData> {
    let has = |table: &str| tables.iter().any(|seen| seen == table);
    let mut groups = Archives::new();
    let mut skipped = rows(db, "SELECT InnerId, Name FROM cultivate_projects", |row| {
        let id: String = row.get(0)?;
        let name: String = row.get(1)?;
        groups.insert(
            id,
            Archive {
                name: Some(name),
                ..Archive::default()
            },
        );
        Ok(())
    })?;
    let mut levels = HashMap::<String, Value>::new();
    if has("cultivate_entry_level_informations") {
        skipped += rows(
            db,
            "SELECT EntryId, AvatarLevelFrom, AvatarLevelTo, SkillALevelFrom, SkillALevelTo,
              SkillELevelFrom, SkillELevelTo, SkillQLevelFrom, SkillQLevelTo, WeaponLevelFrom,
              WeaponLevelTo, AvatarIsPromoting, WeaponIsPromoting
             FROM cultivate_entry_level_informations ORDER BY InnerId",
            |row| {
                let id: String = row.get(0)?;
                let mut values = serde_json::Map::new();
                for (index, key) in LEVEL_KEYS.into_iter().enumerate() {
                    let value: u32 = row.get(index + 1)?;
                    if index >= 10 {
                        values.insert(key.to_owned(), json!(value != 0));
                    } else if value > 0 {
                        values.insert(key.to_owned(), json!(value));
                    }
                }
                levels.insert(id, Value::Object(values));
                Ok(())
            },
        )?;
    }
    if has("cultivate_entries") {
        skipped += rows(
            db,
            "SELECT ProjectId, InnerId, Type, Id FROM cultivate_entries ORDER BY Type, Id, InnerId",
            |row| {
                let project: String = row.get(0)?;
                let group = groups.get_mut(&project).ok_or_else(invalid)?;
                let record = (|| -> rusqlite::Result<_> {
                    let entry: String = row.get(1)?;
                    let kind: u32 = row.get(2)?;
                    let target: u32 = row.get(3)?;
                    Ok(json!({
                        "target_type": kind, "target_id": target, "levels": levels.remove(&entry)
                    }))
                })();
                match record {
                    Ok(record) => group.entries.push(record),
                    Err(_) => group.skipped += 1,
                }
                Ok(())
            },
        )?;
    }
    Ok(finish(Kind::Cultivation, groups, skipped))
}

fn history(db: &Connection, kind: Kind, table: &str, column: &str) -> rusqlite::Result<ReadData> {
    let mut groups = Archives::new();
    // All identifiers here come from the literal table list in read().
    let sql = format!("SELECT Uid, ScheduleId, {column} FROM {table} ORDER BY ScheduleId, InnerId");
    let skipped = rows(db, &sql, |row| {
        let uid = uid(&row.get::<_, String>(0)?).ok_or_else(invalid)?;
        let group = groups.entry(uid.to_string()).or_insert_with(|| Archive {
            uid: Some(uid),
            ..Archive::default()
        });
        match historical_row(kind, row) {
            Ok((entry, from, to)) => {
                group.dates.include(from);
                group.dates.include(to);
                group.entries.push(entry);
            }
            Err(_) => group.skipped += 1,
        }
        Ok(())
    })?;
    Ok(finish(kind, groups, skipped))
}

fn historical_row(
    kind: Kind,
    row: &Row<'_>,
) -> rusqlite::Result<(Value, Option<i64>, Option<i64>)> {
    let input: String = row.get(2)?;
    let input: Value = serde_json::from_str(&input).map_err(|_| invalid())?;
    let mut result = payload::project(kind, &input).ok_or_else(invalid)?;
    let season: u32 = row.get(1)?;
    let schedule = if matches!(kind, Kind::Abyss) {
        &input
    } else {
        &input["schedule"]
    };
    let from = payload::unix_seconds(&schedule["start_time"]);
    let to = payload::unix_seconds(&schedule["end_time"]);
    result.insert("season".to_owned(), json!(season));
    result.insert("start_at".to_owned(), json!(from));
    result.insert("end_at".to_owned(), json!(to));
    Ok((Value::Object(result), from, to))
}
