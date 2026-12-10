// SPDX-License-Identifier: MIT

use serde::Deserialize;
use serde_json::{Value, json, value::RawValue};
use storage::{Check, Db, Outcome, Session};

use crate::api::{ArtifactQuery, Reply, Section, valid_uid};
use crate::capture::now_ms;

pub fn save(
    db: &mut Db,
    uid: u64,
    leyline: &str,
    live: Option<(u64, bool)>,
) -> Result<Value, &'static str> {
    if !valid_uid(uid) {
        return Err("invalid_uid");
    }
    let mut value: Value = serde_json::from_str(leyline).map_err(|_| "invalid_leyline")?;
    let fields = value.as_object_mut().ok_or("invalid_leyline")?;
    fields.remove("headless_partial");
    if let Some((_, partial)) = live {
        fields.insert("headless_partial".to_string(), json!(partial));
    }
    let raw = serde_json::to_vec(&value).map_err(|_| "invalid_leyline")?;
    let export = account::from_value(value).map_err(|_| "invalid_leyline")?;
    if export.uid() != Some(uid) {
        return Err("uid_mismatch");
    }
    let now = now_ms() as i64;
    let taken = export
        .taken_at()
        .filter(|taken| *taken > 0 && *taken <= now + 5_000)
        .ok_or("invalid_timestamp")?;
    if live.is_some_and(|(start, _)| taken < start as i64) {
        return Err("stale_capture");
    }
    let outcome = db
        .import(
            &export,
            &raw,
            taken,
            now,
            Check::Confirmed,
            live.map(|_| Session::New),
        )
        .map_err(|_| "storage_error")?;
    let (id, duplicate) = match outcome {
        Outcome::Saved { snapshot } => (snapshot.id, false),
        Outcome::Duplicate { id, .. } => (id, true),
        Outcome::NeedsConfirmation { .. } => return Err("storage_error"),
    };
    Ok(json!({"uid":uid.to_string(),"observed_at":taken,"snapshot_id":id,"duplicate":duplicate}))
}

// Stored snapshots were already validated at import. Borrow their sections so
// a materials query does not allocate the account's entire inventory.
#[derive(Deserialize)]
struct StoredSnapshot<'a> {
    format: String,
    version: u64,
    gi_player: Option<account::Player>,
    #[serde(borrow)]
    headless_partial: Option<&'a RawValue>,
    #[serde(borrow)]
    materials: Option<&'a RawValue>,
    #[serde(borrow)]
    characters: Option<&'a RawValue>,
    #[serde(borrow)]
    weapons: Option<&'a RawValue>,
    #[serde(borrow)]
    artifacts: Option<&'a RawValue>,
}

impl StoredSnapshot<'_> {
    fn section(&self, section: Section) -> Option<&RawValue> {
        match section {
            Section::Materials => self.materials,
            Section::Characters => self.characters,
            Section::Weapons => self.weapons,
            Section::Artifacts => self.artifacts,
        }
    }
}

fn matching_artifacts(raw: &str, query: &ArtifactQuery) -> serde_json::Result<Value> {
    let rows: Vec<&RawValue> = serde_json::from_str(raw)?;
    let mut matching = Vec::new();
    for row in rows {
        let artifact = serde_json::from_str(row.get())?;
        if query.matches(&artifact) {
            let mut row: serde_json::Map<String, Value> = serde_json::from_str(row.get())?;
            row.retain(|key, _| {
                matches!(
                    key.as_str(),
                    "setKey"
                        | "slotKey"
                        | "mainStatKey"
                        | "location"
                        | "level"
                        | "rarity"
                        | "lock"
                        | "substats"
                        | "unactivatedSubstats"
                )
            });
            matching.push(Value::Object(row));
        }
    }
    Ok(Value::Array(matching))
}

pub fn snapshot(
    db: &Db,
    uid: u64,
    section: Section,
    max_age: Option<u64>,
    artifact_query: Option<&ArtifactQuery>,
) -> Reply {
    if !valid_uid(uid) {
        return Reply::code("invalid_uid");
    }
    let Ok(rows) = db.list() else {
        return Reply::code("storage_error");
    };
    let Some(row) = rows
        .into_iter()
        .find(|r| r.uid == Some(uid) && r.has_raw && r.id > 0)
    else {
        return Reply::code("snapshot_missing");
    };
    let observed = json!({"uid":uid.to_string(),"observed_at":row.taken_at});
    if max_age
        .is_some_and(|age| now_ms().saturating_sub(row.taken_at as u64) > age.saturating_mul(1000))
    {
        return Reply::new("snapshot_stale", observed);
    }
    let Ok(Some(raw)) = db.raw(row.id) else {
        return Reply::code("storage_error");
    };
    let Ok(export) = serde_json::from_slice::<StoredSnapshot<'_>>(&raw) else {
        return Reply::code("storage_error");
    };
    if export.format != "GOOD" || !(1..=3).contains(&export.version) {
        return Reply::code("storage_error");
    }
    if export.gi_player.as_ref().and_then(|player| player.uid) != Some(uid) {
        return Reply::code("uid_mismatch");
    }
    let field = export.section(section);
    let coverage = if field.is_none() {
        "unobserved"
    } else if export
        .headless_partial
        .is_some_and(|value| value.get() == "true")
    {
        "partial"
    } else {
        "present"
    };
    let data = match (section, artifact_query, field) {
        (_, _, None) => Ok(Value::Null),
        (Section::Artifacts, Some(query), Some(field)) => matching_artifacts(field.get(), query),
        (_, _, Some(field)) => serde_json::from_str(field.get()),
    };
    let Ok(data) = data else {
        return Reply::code("storage_error");
    };
    let mut result = json!({
        "schema_version": 1, "uid": uid.to_string(), "observed_at": row.taken_at,
        "source": if row.session.is_some() { "moongazer_capture" } else { "leyline_import" },
        "coverage": coverage, "section": section.key(),
    });
    result["data"] = data;
    Reply::new("ok", result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artifact_query_projects_only_matching_rows_without_changing_the_full_snapshot() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 100_000_001;
        let artifact = json!({
            "setKey": "FakeSet", "slotKey": "circlet", "mainStatKey": "critRate_",
            "level": 0, "rarity": 5, "location": "", "gi_guid": "201",
            "unactivatedSubstats": [{"key": "atk_", "value": 4.7, "initialValue": 4.7}]
        });
        let doc = json!({
            "format": "GOOD", "version": 3, "leyline": true,
            "timestamp": now_ms(), "gi_player": {"uid": uid},
            "artifacts": [artifact, {
                "setKey": "FakeSet", "slotKey": "goblet", "mainStatKey": "atk_",
                "level": 20, "rarity": 5, "location": "FakeHero"
            }]
        });
        save(&mut db, uid, &doc.to_string(), None).unwrap();
        let query = ArtifactQuery {
            slot: Some("circlet".into()),
            character: Some(String::new()),
            ..ArtifactQuery::default()
        };
        let filtered = snapshot(&db, uid, Section::Artifacts, None, Some(&query));
        assert_eq!(filtered.data["data"].as_array().unwrap().len(), 1);
        assert!(filtered.data["data"][0].get("gi_guid").is_none());
        assert_eq!(
            filtered.data["data"][0]["unactivatedSubstats"],
            artifact["unactivatedSubstats"]
        );
        let full = snapshot(&db, uid, Section::Artifacts, None, None);
        assert_eq!(full.data["data"], doc["artifacts"]);
    }

    #[test]
    fn only_fresh_matching_captures_are_saved() {
        let mut db = Db::open_in_memory().unwrap();
        let now = now_ms();
        let uid = 100_000_001;
        let doc = json!({"format":"GOOD","version":3,"leyline":true,
            "timestamp":now-1000,"gi_player":{"uid":uid},"materials":{"Mora":42}})
        .to_string();
        assert_eq!(
            save(&mut db, uid + 1, &doc, None).unwrap_err(),
            "uid_mismatch"
        );
        assert_eq!(
            save(&mut db, uid, &doc, Some((now, false))).unwrap_err(),
            "stale_capture"
        );
        save(&mut db, uid, &doc, Some((now - 2000, true))).unwrap();
        assert_eq!(
            snapshot(&db, uid, Section::Materials, Some(30), None).data["data"]["Mora"],
            42
        );
        assert_eq!(
            snapshot(&db, uid, Section::Materials, None, None).data["coverage"],
            "partial"
        );
        assert_eq!(
            snapshot(&db, uid, Section::Materials, Some(0), None).status,
            "snapshot_stale"
        );
        assert_eq!(
            snapshot(&db, uid, Section::Weapons, None, None).data["coverage"],
            "unobserved"
        );
        assert_eq!(
            snapshot(&db, uid + 1, Section::Materials, None, None).status,
            "snapshot_missing"
        );
    }

    #[test]
    fn reads_sections_from_an_older_leyline_snapshot() {
        let mut db = Db::open_in_memory().unwrap();
        let uid = 100_000_001;
        let doc = json!({
            "format": "GOOD", "version": 1,
            "timestamp": now_ms(), "gi_player": {"uid": uid},
            "characters": [],
            "weapons": [{"key": "DullBlade", "level": 1, "ascension": 0, "refinement": 1}]
        });
        save(&mut db, uid, &doc.to_string(), None).unwrap();

        let characters = snapshot(&db, uid, Section::Characters, None, None);
        assert_eq!(characters.data["coverage"], "present");
        assert_eq!(characters.data["data"], doc["characters"]);
        let weapons = snapshot(&db, uid, Section::Weapons, None, None);
        assert_eq!(weapons.data["data"], doc["weapons"]);
    }
}
