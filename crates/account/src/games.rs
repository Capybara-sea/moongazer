// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Inventory exports for Star Rail and Zenless Zone Zero.

mod scan;
mod snapshot;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Game {
    Hsr,
    Zzz,
}

impl Game {
    pub fn key(self) -> &'static str {
        match self {
            Self::Hsr => "hkrpg",
            Self::Zzz => "nap",
        }
    }
}

#[derive(Serialize, Deserialize)]
pub struct Character {
    pub key: String,
    pub level: u8,
    pub rank: Option<u8>,
    pub ascension: Option<u8>,
    #[serde(default)]
    pub skills: BTreeMap<String, u8>,
}

#[derive(Serialize, Deserialize)]
pub struct Weapon {
    pub key: String,
    pub level: u8,
    pub rank: Option<u8>,
    pub ascension: Option<u8>,
    pub owner: Option<String>,
    #[serde(default, rename = "ownerUnknown")]
    pub owner_unknown: bool,
    pub locked: bool,
}

#[derive(Serialize, Deserialize)]
pub struct Stat {
    pub key: String,
    /// ZOOD stores roll counts. Other exports store actual values.
    pub value: f64,
}

#[derive(Serialize, Deserialize)]
pub struct Gear {
    pub set: String,
    pub slot: String,
    pub level: u8,
    pub rarity: String,
    pub main: String,
    #[serde(rename = "mainValue")]
    pub main_value: Option<f64>,
    pub stats: Vec<Stat>,
    pub owner: Option<String>,
    #[serde(default, rename = "ownerUnknown")]
    pub owner_unknown: bool,
    pub locked: bool,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inventory {
    /// Screen reads may only cover part of a category. Require confirmation on every import.
    #[serde(skip)]
    pub screen: bool,
    pub characters: Vec<Character>,
    pub weapons: Vec<Weapon>,
    pub gear: Vec<Gear>,
    pub jade: Option<u32>,
    pub shards: Option<u32>,
    pub material_types: Option<usize>,
    #[serde(default)]
    pub team: Vec<TeamMember>,
    /// A full disc snapshot distinguishes an empty bag from a skipped scan.
    #[serde(default)]
    pub full_discs: bool,
}

#[derive(Serialize, Deserialize)]
pub struct TeamMember {
    pub key: String,
    pub stats: BTreeMap<String, i64>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct Pull {
    pub id: String,
    pub banner: String,
    pub item: String,
    pub rank: Option<u8>,
    pub time: i64,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub extra: BTreeMap<String, String>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub uid: u32,
    pub inventory: Inventory,
    pub pulls: Vec<Pull>,
    pub inventory_at: Option<i64>,
    pub pulls_at: Option<i64>,
    pub timezone: Option<i32>,
    pub lang: Option<String>,
}

pub fn field(value: &Value, key: &str) -> Option<String> {
    match value.get(key)? {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_owned()),
        Value::Number(n) if n.is_u64() => Some(n.to_string()),
        _ => None,
    }
}

fn level(row: &Value, max: u8, min: u8) -> Option<u8> {
    field(row, "level")?
        .parse()
        .ok()
        .filter(|n| (min..=max).contains(n))
}

fn number(row: &Value, key: &str) -> Option<u8> {
    field(row, key)?.parse().ok()
}

fn skills(row: &Value, hsr: bool) -> BTreeMap<String, u8> {
    let keys: &[&str] = if hsr {
        &["basic", "skill", "ult", "talent", "elation"]
    } else {
        &["basic", "dodge", "assist", "special", "chain", "core"]
    };
    keys.iter()
        .filter_map(|&key| Some((key.to_owned(), number(row, key)?)))
        .collect()
}

fn rows<T>(root: &Value, key: &str, parse: impl Fn(&Value) -> Option<T>) -> Option<Vec<T>> {
    match root.get(key) {
        None => Some(Vec::new()),
        Some(items) => items.as_array()?.iter().map(parse).collect(),
    }
}

/// No UID in ZOOD or in scans with account identification turned off.
pub fn inventory(game: Game, root: &Value) -> Option<(Option<u32>, Inventory)> {
    if game == Game::Zzz && root.is_array() {
        return Some((None, scan::discs(root)?));
    }
    if root["format"] == "Moongazer" {
        return Some((None, scan::reviewed(game, root)?));
    }
    if game == Game::Zzz && root.get("schema_version").is_some() {
        return snapshot::inventory(root);
    }
    let hsr = game == Game::Hsr;
    let (id, weapons, gear, max) = match game {
        Game::Hsr => {
            if root.get("format").is_some()
                || number(root, "version") != Some(4)
                || !matches!(
                    root["source"].as_str(),
                    Some("HSR-Scanner" | "reliquary_archiver")
                )
            {
                return None;
            }
            ("id", "light_cones", "relics", 80)
        }
        Game::Zzz => {
            // Zenless Optimizer accepts both spellings: ZOOD is its own
            // export, ZOD is what the packet-capture exporters write.
            if !matches!(root["format"].as_str(), Some("ZOOD" | "ZOD"))
                || number(root, "version") != Some(1)
            {
                return None;
            }
            ("key", "wengines", "discs", 60)
        }
    };
    let uid = match root
        .get("uid")
        .or_else(|| root["metadata"].get("uid"))
        .or_else(|| root.get("playerUid"))
    {
        None | Some(Value::Null) => None,
        Some(v) if v == "" || v == 0 || v == "0" => None,
        Some(v) => Some(
            v.as_str()
                .map_or_else(|| v.to_string(), str::to_owned)
                .parse::<u32>()
                .ok()
                .filter(|n| *n > 0)?,
        ),
    };
    let characters = rows(root, "characters", |row| {
        Some(Character {
            key: field(row, id)?,
            level: level(row, max, 1)?,
            rank: number(row, if hsr { "eidolon" } else { "mindscape" }),
            ascension: number(row, if hsr { "ascension" } else { "promotion" }),
            skills: skills(if hsr { &row["skills"] } else { row }, hsr),
        })
    })?;
    let weapons = rows(root, weapons, |row| {
        Some(Weapon {
            key: field(row, id)?,
            level: level(row, max, 1)?,
            rank: number(row, if hsr { "superimposition" } else { "phase" }),
            ascension: number(row, if hsr { "ascension" } else { "modification" }),
            owner: field(row, "location"),
            owner_unknown: false,
            locked: row["lock"] == true,
        })
    })?;
    let gear = rows(root, gear, |row| {
        let mut stats = Vec::new();
        for sub in row.get("substats")?.as_array()? {
            if !hsr && sub["key"] == "" {
                continue;
            }
            let value = sub[if hsr { "value" } else { "upgrades" }].as_f64()?;
            stats.push(Stat {
                key: field(sub, "key")?,
                value,
            });
        }
        Some(Gear {
            set: field(row, if hsr { "set_id" } else { "setKey" })?,
            slot: field(row, if hsr { "slot" } else { "slotKey" })?,
            level: level(row, 15, 0)?,
            rarity: field(row, "rarity")?,
            main: field(row, if hsr { "mainstat" } else { "mainStatKey" })?,
            main_value: None,
            stats,
            owner: field(row, "location"),
            owner_unknown: false,
            locked: row["lock"] == true,
        })
    })?;
    if characters.is_empty() && weapons.is_empty() && gear.is_empty() {
        return None;
    }
    let funds = |key: &str| {
        hsr.then(|| root["gacha"][key].as_u64())?
            .and_then(|n| n.try_into().ok())
    };
    Some((
        uid,
        Inventory {
            characters,
            weapons,
            gear,
            jade: funds("stellar_jade"),
            shards: funds("oneric_shards").or_else(|| funds("oneiric_shards")),
            material_types: root["materials"].as_array().map(Vec::len),
            ..Inventory::default()
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn star_rail_scans_keep_duplicate_equipment_and_owners() {
        let mut file = json!({
            "source":"HSR-Scanner","version":4,"metadata":{"uid":1},
            "characters":[{"id":"1","level":80,"eidolon":2}],
            "light_cones":[{"id":"2","level":20,"location":"1","superimposition":3},{"id":"2","level":1}],
            "relics":[{"set_id":"3","slot":"Head","level":15,"rarity":5,"mainstat":"HP","location":"1",
                "substats":[{"key":"ATK","value":16.9}]}]
        });
        for source in ["HSR-Scanner", "reliquary_archiver"] {
            file["source"] = json!(source);
            let (uid, data) = inventory(Game::Hsr, &file).expect("synthetic scan");
            assert!(uid.is_some());
            assert_eq!(data.characters.len(), 1);
            assert_eq!(data.weapons.len(), 2);
            assert!(data.weapons[0].owner.as_ref() == Some(&data.characters[0].key));
            assert_eq!(data.gear[0].stats.len(), 1);
            assert!(inventory(Game::Zzz, &file).is_none());
        }
        file["relics"][0]["level"] = json!(16);
        assert!(inventory(Game::Hsr, &file).is_none());
    }

    #[test]
    fn zood_preserves_slot_six_and_skips_empty_substat_placeholders() {
        let mut file = json!({
            "format":"ZOOD","version":1,
            "characters":[{"key":"Fake","level":60,"mindscape":1}],
            "wengines":[{"key":"Test","level":60,"phase":2,"location":"Fake"}],
            "discs":[{"setKey":"Demo","slotKey":"6","level":15,"rarity":"S","mainStatKey":"atk_",
                "substats":[{"key":"","upgrades":0},{"key":"hp","upgrades":3}]}]
        });
        let (uid, data) = inventory(Game::Zzz, &file).expect("synthetic ZOOD");
        assert!(uid.is_none());
        assert_eq!(data.characters.len(), 1);
        assert_eq!(data.weapons.len(), 1);
        assert_eq!(data.gear.len(), 1);
        assert_eq!(data.gear[0].stats.len(), 1);
        file["discs"] = json!([{}]);
        assert!(inventory(Game::Zzz, &file).is_none());
        file["discs"] = json!([]);
        file["version"] = json!(2);
        assert!(inventory(Game::Zzz, &file).is_none());
    }

    #[test]
    fn zod_capture_uses_player_uid_and_the_same_inventory_shape() {
        let file = json!({
            "format":"ZOD","version":1,"playerUid":123456789,
            "characters":[{"key":"Fake","level":60,"mindscape":1,"basic":5}],
            "wengines":[{"key":"Test","level":60,"phase":2,"modification":0,"location":"Fake"}],
            "discs":[{"setKey":"Demo","slotKey":"6","level":0,"rarity":"A","mainStatKey":"atk_",
                "substats":[{"key":"hp","upgrades":0}],"location":"Fake"}]
        });
        let (uid, data) = inventory(Game::Zzz, &file).expect("synthetic ZOD");
        assert_eq!(uid, Some(123456789));
        assert_eq!(data.characters.len(), 1);
        assert_eq!(data.weapons.len(), 1);
        assert_eq!(data.gear.len(), 1);
        assert_eq!(data.gear[0].level, 0);
        assert_eq!(data.gear[0].rarity, "A");
    }
}
