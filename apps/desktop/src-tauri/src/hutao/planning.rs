// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

use std::collections::HashMap;

use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub items: HashMap<u32, Item>,
    pub talent_phases: [u8; 10],
}

#[derive(Deserialize)]
pub struct Item {
    pub key: String,
    pub kind: TargetKind,
    pub caps: Vec<u64>,
}

#[derive(Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TargetKind {
    Character,
    Weapon,
}

impl Catalog {
    /// A project's entries as planner goals, without ids: the plan gives them.
    pub fn goals(&self, entries: &[Value]) -> Vec<Value> {
        entries
            .iter()
            .filter_map(|entry| self.goal(entry))
            .collect()
    }

    fn goal(&self, entry: &Value) -> Option<Value> {
        let target = u32::try_from(entry["target_id"].as_u64()?).ok()?;
        let item = self.items.get(&target)?;
        let levels = &entry["levels"];
        match (entry["target_type"].as_u64()?, &item.kind) {
            (1, TargetKind::Character) => self.character(item, levels),
            (2, TargetKind::Weapon) => {
                let level = levels["weapon_level_to"].as_u64()?;
                let phase = level_phase(
                    &item.caps,
                    level,
                    levels["weapon_level_from"].as_u64(),
                    levels["weapon_is_promoting"].as_bool() == Some(true),
                )?;
                Some(
                    json!({ "kind": "weapon", "key": item.key, "to": { "level": level, "phase": phase } }),
                )
            }
            _ => None,
        }
    }

    fn character(&self, item: &Item, levels: &Value) -> Option<Value> {
        const TALENTS: [(&str, &str); 3] = [
            ("skill_a_level_from", "skill_a_level_to"),
            ("skill_e_level_from", "skill_e_level_to"),
            ("skill_q_level_from", "skill_q_level_to"),
        ];
        let [auto, skill, burst] = TALENTS.map(|(from, to)| {
            levels[to]
                .as_u64()
                .filter(|level| (1..=10).contains(level) && Some(*level) != levels[from].as_u64())
                .unwrap_or(0)
        });
        let original = levels["avatar_level_from"].as_u64();
        let requested = levels["avatar_level_to"].as_u64();
        let talent = auto.max(skill).max(burst);
        if requested.is_none() && talent == 0 {
            return None;
        }
        // Levels past the last cap (95, 100) aim at the last cap: the planner has no goals past it.
        let mut level = requested.or(original).unwrap_or(1).min(*item.caps.last()?);
        let mut phase = level_phase(
            &item.caps,
            level,
            original,
            levels["avatar_is_promoting"].as_bool() == Some(true),
        )?;
        if let Some(talent_phase) = talent
            .checked_sub(1)
            .and_then(|index| self.talent_phases.get(index as usize))
            && usize::from(*talent_phase) > phase
        {
            phase = usize::from(*talent_phase);
            level = level.max(*item.caps.get(phase - 1)?);
        }
        Some(json!({
            "kind": "character", "key": item.key,
            "to": { "stage": { "level": level, "phase": phase }, "talents": { "auto": auto, "skill": skill, "burst": burst } }
        }))
    }
}

fn level_phase(caps: &[u64], level: u64, from: Option<u64>, promoting: bool) -> Option<usize> {
    if level == 0 {
        return None;
    }
    let phase = caps.iter().position(|cap| level <= *cap)?;
    let ascension_only =
        promoting && from == Some(level) && level == caps[phase] && phase + 1 < caps.len();
    Some(phase + usize::from(ascension_only))
}
