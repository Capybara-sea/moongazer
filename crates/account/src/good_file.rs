// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Plain GOOD files for other tools, made from the exports the app keeps.

use serde_json::{Map, Value, json};

const CHARACTER: &[&str] = &["key", "level", "constellation", "ascension", "talent"];
const TALENT: &[&str] = &["auto", "skill", "burst"];
const WEAPON: &[&str] = &[
    "key",
    "level",
    "ascension",
    "refinement",
    "location",
    "lock",
];
const ARTIFACT: &[&str] = &[
    "setKey",
    "slotKey",
    "level",
    "rarity",
    "mainStatKey",
    "location",
    "lock",
    "substats",
    "totalRolls",
    "astralMark",
    "elixirCrafted",
    "unactivatedSubstats",
];
const SUBSTAT: &[&str] = &["key", "value", "initialValue"];

/// A GOOD v3 file, and how many of each it lists.
#[derive(Debug)]
pub struct GoodFile {
    pub json: String,
    pub characters: usize,
    pub weapons: usize,
    pub artifacts: usize,
}

/// `export` as a GOOD v3 file by `source`. It copies the fields GOOD defines
/// rather than dropping the known extensions, so the account's data and any
/// field added later stay out. A list the export lacks is left out.
pub fn good_file(export: &str, source: &str) -> serde_json::Result<GoodFile> {
    let export: Value = serde_json::from_str(export)?;
    let mut file = Map::new();
    file.insert("format".to_owned(), json!("GOOD"));
    file.insert("version".to_owned(), json!(3));
    file.insert("source".to_owned(), json!(source));
    let mut list = |name: &str, item: fn(&Value) -> Value| {
        let items = export.get(name).and_then(Value::as_array);
        if let Some(items) = items {
            file.insert(name.to_owned(), items.iter().map(item).collect());
        }
        items.map_or(0, Vec::len)
    };
    let characters = list("characters", character);
    let weapons = list("weapons", |weapon| Value::Object(pick(weapon, WEAPON)));
    let artifacts = list("artifacts", artifact);
    if let Some(materials) = export.get("materials") {
        file.insert("materials".to_owned(), materials.clone());
    }
    Ok(GoodFile {
        json: serde_json::to_string(&file)?,
        characters,
        weapons,
        artifacts,
    })
}

fn pick(item: &Value, fields: &[&str]) -> Map<String, Value> {
    fields
        .iter()
        .filter_map(|&field| Some((field.to_owned(), item.get(field)?.clone())))
        .collect()
}

fn character(item: &Value) -> Value {
    let mut character = pick(item, CHARACTER);
    if let Some(talent) = character.get_mut("talent") {
        *talent = Value::Object(pick(talent, TALENT));
    }
    Value::Object(character)
}

fn artifact(item: &Value) -> Value {
    let mut artifact = pick(item, ARTIFACT);
    // As Capture before 1.17.18 spelled it.
    if let Some(crafted) = item.get("elixerCrafted") {
        artifact
            .entry("elixirCrafted")
            .or_insert_with(|| crafted.clone());
    }
    for field in ["substats", "unactivatedSubstats"] {
        if let Some(Value::Array(substats)) = artifact.get_mut(field) {
            for substat in substats {
                *substat = Value::Object(pick(substat, SUBSTAT));
            }
        }
    }
    Value::Object(artifact)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    /// A synthetic export with an extension at every level.
    fn leyline() -> Value {
        json!({
            "format": "GOOD", "version": 3, "source": "Fake Exporter", "leyline": 1,
            "timestamp": 1_000,
            "characters": [
                {"key": "FakeHero", "level": 90, "ascension": 6, "constellation": 1,
                 "talent": {"auto": 1, "skill": 9, "burst": 10, "gi_new": 1}, "gi_new": 1}
            ],
            "weapons": [
                {"key": "FakeBlade", "level": 90, "ascension": 6, "refinement": 5,
                 "location": "FakeHero", "lock": true, "gi_guid": "101", "gi_exp": 5}
            ],
            "artifacts": [
                {"setKey": "FakeSet", "slotKey": "flower", "level": 0, "rarity": 5,
                 "mainStatKey": "hp", "location": "", "lock": false,
                 "substats": [{"key": "critRate_", "value": 3.9, "initialValue": 3.9, "gi_new": 1}],
                 "totalRolls": 3, "astralMark": true, "elixirCrafted": true,
                 "unactivatedSubstats": [{"key": "atk", "value": 19, "initialValue": 19, "mg_new": 1}],
                 "gi_guid": "201", "gi_exp": 5, "gi_rolls": "0011"},
                {"setKey": "FakeSet", "slotKey": "plume", "level": 4, "rarity": 4,
                 "mainStatKey": "atk", "location": "", "lock": false, "substats": [],
                 "elixerCrafted": true}
            ],
            "materials": {"Mora": 1_000, "FakeOre": 3},
            "gi_player": {"uid": 111_111_111, "nickname": "Fake"},
            "gi_achievements": [81_000],
            "mg_new": {"key": 1},
            "unknown": 1
        })
    }

    fn convert(export: &Value) -> (GoodFile, Value) {
        let file = good_file(&export.to_string(), "Moongazer").unwrap();
        let value = serde_json::from_str(&file.json).unwrap();
        (file, value)
    }

    /// The path of every key, list items sharing one.
    fn paths(value: &Value, at: &str, out: &mut BTreeSet<String>) {
        match value {
            Value::Object(map) => {
                for (key, value) in map {
                    let path = format!("{at}/{key}");
                    paths(value, &path, out);
                    out.insert(path);
                }
            }
            Value::Array(items) => items.iter().for_each(|item| paths(item, at, out)),
            _ => {}
        }
    }

    fn all_paths(value: &Value) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        paths(value, "", &mut out);
        out
    }

    #[test]
    fn only_the_fields_good_defines_are_kept() {
        let export = leyline();
        let (file, value) = convert(&export);
        assert_eq!((file.characters, file.weapons, file.artifacts), (1, 1, 2));
        let before = all_paths(&export);
        let after = all_paths(&value);
        let lost: Vec<_> = before.difference(&after).map(String::as_str).collect();
        assert_eq!(
            lost,
            [
                "/artifacts/elixerCrafted",
                "/artifacts/gi_exp",
                "/artifacts/gi_guid",
                "/artifacts/gi_rolls",
                "/artifacts/substats/gi_new",
                "/artifacts/unactivatedSubstats/mg_new",
                "/characters/gi_new",
                "/characters/talent/gi_new",
                "/gi_achievements",
                "/gi_player",
                "/gi_player/nickname",
                "/gi_player/uid",
                "/leyline",
                "/mg_new",
                "/mg_new/key",
                "/timestamp",
                "/unknown",
                "/weapons/gi_exp",
                "/weapons/gi_guid",
            ]
        );
        assert!(after.is_subset(&before));
    }

    #[test]
    fn kept_fields_keep_their_values() {
        let export = leyline();
        let (_, value) = convert(&export);
        for path in [
            "/format",
            "/version",
            "/characters/0/level",
            "/characters/0/talent/burst",
            "/weapons/0/location",
            "/artifacts/0/totalRolls",
            "/artifacts/0/astralMark",
            "/artifacts/0/substats/0/value",
            "/artifacts/0/unactivatedSubstats/0/initialValue",
            "/materials",
        ] {
            assert!(value.pointer(path).is_some(), "{path} is missing");
            assert!(
                value.pointer(path) == export.pointer(path),
                "{path} changed"
            );
        }
        assert!(value["source"] == "Moongazer");
        // Both spellings come out as GOOD's.
        assert!(value["artifacts"][0]["elixirCrafted"] == true);
        assert!(value["artifacts"][1]["elixirCrafted"] == true);
    }

    #[test]
    fn a_missing_list_is_left_out() {
        for name in ["characters", "weapons", "artifacts", "materials"] {
            let mut export = leyline();
            export.as_object_mut().unwrap().remove(name);
            let (_, value) = convert(&export);
            assert!(value.get(name).is_none(), "{name}");
            assert_eq!(value.as_object().unwrap().len(), 6, "{name}");
        }
    }

    #[test]
    fn an_export_that_is_not_json_fails() {
        assert!(good_file("not json", "Moongazer").is_err());
    }
}
