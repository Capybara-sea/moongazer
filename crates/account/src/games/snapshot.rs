// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! zzz-disc-archiver snapshot.json, schema version 1.

use serde_json::Value;

use super::{
    Character, Gear, Inventory, Stat, TeamMember, Weapon, field, level, number, rows, skills,
};

fn stat(row: &Value) -> Option<Stat> {
    let name = field(row, "key")?;
    let key = match name.as_str() {
        "anomaly_proficiency" => "anomProf",
        "anomaly_mastery_pct" => "anomMas_",
        "energy_regen_pct" => "enerRegen_",
        "unknown" => {
            return Some(Stat {
                key: field(row, "property_id")?,
                value: row["value"].as_f64()?,
            });
        }
        other => other,
    };
    Some(Stat {
        key: key.replace("_pct", "_"),
        value: row["value"].as_f64()?,
    })
}

pub(super) fn inventory(root: &Value) -> Option<(Option<u32>, Inventory)> {
    if root["schema_version"] != "1"
        || root["complete"] != true
        || !root["generator"].as_str()?.starts_with("zzz-disc-archiver")
    {
        return None;
    }
    for (list, count) in [
        ("discs", "total_discs"),
        ("agents", "agents_count"),
        ("weapons", "weapons_count"),
    ] {
        if root[list].as_array()?.len() as u64 != root[count].as_u64()? {
            return None;
        }
    }
    let uid = match field(root, "player_uid") {
        Some(id) if id != "0" => Some(id.parse::<u32>().ok().filter(|n| *n != 0)?),
        _ => None,
    };
    let characters = rows(root, "agents", |row| {
        let mut levels = skills(&row["skills"], false);
        // ZOOD's base core skill is zero. The archiver numbers it from one.
        if let Some(core) = levels.get_mut("core") {
            *core = core.checked_sub(1)?;
        }
        Some(Character {
            key: field(row, "id")?,
            level: level(row, 60, 1)?,
            rank: number(row, "mindscape"),
            ascension: number(row, "promotion"),
            skills: levels,
        })
    })?;
    let weapons = rows(root, "weapons", |row| {
        Some(Weapon {
            key: field(row, "template_id")?,
            level: level(row, 60, 0)?,
            rank: number(row, "phase"),
            ascension: number(row, "modification"),
            owner: field(row, "equipped_agent_id"),
            owner_unknown: false,
            locked: row["locked"] == true,
        })
    })?;
    let gear = rows(root, "discs", |row| {
        let main = stat(&row["main_stat"])?;
        Some(Gear {
            set: field(row, "set_id")?,
            slot: number(row, "slot")
                .filter(|s| (1..=6).contains(s))?
                .to_string(),
            level: level(row, 15, 0)?,
            rarity: field(row, "rarity")?,
            main: main.key,
            main_value: Some(main.value),
            stats: rows(row, "sub_stats", stat)?,
            locked: row["locked"] == true,
            owner: field(row, "equipped_agent_id"),
            owner_unknown: false,
        })
    })?;
    let team = rows(root, "team_panels", |row| {
        // Only the three-digit totals describe the out-of-combat character panel.
        let stats = row["stats"]
            .as_object()?
            .iter()
            .filter_map(|(id, v)| {
                if id.len() != 3 {
                    return None;
                }
                Some((id.clone(), v.as_i64()?))
            })
            .collect();
        Some(TeamMember {
            key: field(row, "agent_id")?,
            stats,
        })
    })?;
    Some((
        uid,
        Inventory {
            characters,
            weapons,
            gear,
            team,
            material_types: root["materials"].as_object().map(|m| m.len()),
            full_discs: true,
            ..Inventory::default()
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_a_complete_snapshot_can_replace_discs() {
        let mut file = json!({
            "schema_version":"1","generator":"zzz-disc-archiver test","player_uid":"1",
            "complete":false,"agents_count":1,"weapons_count":1,"total_discs":1,
            "agents":[{"id":1,"level":50,"skills":{"basic":10,"core":4}}],
            "team_panels":[{"agent_id":1,"stats":{"111":123,"201":456,"11101":120}}],
            "weapons":[{"template_id":2,"level":40,"phase":3,"equipped_agent_id":1}],
            "discs":[{"set_id":3,"slot":5,"level":15,"rarity":"S","equipped_agent_id":1,
                "main_stat":{"key":"atk_pct","value":30.0},
                "sub_stats":[{"key":"crit_rate_pct","value":4.8}]}]
        });
        assert!(inventory(&file).is_none());
        file["complete"] = json!(true);
        let (uid, data) = inventory(&file).expect("full inventory");
        assert!(uid.is_some() && data.full_discs);
        assert_eq!(data.characters[0].skills.len(), 2);
        assert_eq!(data.team[0].stats.len(), 2);
        assert!(data.weapons[0].owner == data.gear[0].owner);
        assert!(data.gear[0].main_value.is_some() && data.gear[0].stats[0].key.ends_with('_'));
        file["discs"] = json!([]);
        assert!(inventory(&file).is_none());
        file["total_discs"] = json!(0);
        assert!(inventory(&file).is_some());
    }
}
