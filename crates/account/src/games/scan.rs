// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Screen exports have no account identity or reliable equipment ownership.

use serde_json::Value;

use super::{Character, Game, Gear, Inventory, Stat, Weapon, field, level, number};

fn disc_stat(value: &Value) -> Option<Stat> {
    let fields = value.as_object()?;
    if fields.len() != 1 {
        return None;
    }
    let (label, raw) = fields.iter().next()?;
    // ZZZ-Scanner.Next writes flat values as numbers and percentages as strings.
    let (value, percent) = match raw.as_str() {
        Some(text) => (text.strip_suffix('%')?.parse::<f64>().ok()?, true),
        None => (raw.as_f64()?, false),
    };
    if !value.is_finite() || value < 0.0 {
        return None;
    }
    let name = label
        .strip_suffix("\u{767e}\u{5206}\u{6bd4}")
        .unwrap_or(label);
    let key = match name {
        "\u{751f}\u{547d}\u{503c}" => "hp",
        "\u{653b}\u{51fb}\u{529b}" => "atk",
        "\u{9632}\u{5fa1}\u{529b}" => "def",
        "\u{51b2}\u{51fb}\u{529b}" => "impact",
        "\u{7a7f}\u{900f}\u{503c}" => "pen",
        "\u{7a7f}\u{900f}\u{7387}" => "pen_ratio",
        "\u{66b4}\u{51fb}\u{7387}" => "crit_rate",
        "\u{66b4}\u{51fb}\u{4f24}\u{5bb3}" => "crit_dmg",
        "\u{5f02}\u{5e38}\u{638c}\u{63a7}" => "anomMas",
        "\u{5f02}\u{5e38}\u{7cbe}\u{901a}" => "anomProf",
        "\u{80fd}\u{91cf}\u{81ea}\u{52a8}\u{56de}\u{590d}" | "\u{80fd}\u{91cf}\u{56de}\u{590d}" => {
            "enerRegen"
        }
        "\u{4ee5}\u{592a}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "ether_dmg",
        "\u{7269}\u{7406}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "physical_dmg",
        "\u{51b0}\u{5c5e}\u{6027}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "ice_dmg",
        "\u{7535}\u{5c5e}\u{6027}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "electric_dmg",
        "\u{706b}\u{5c5e}\u{6027}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "fire_dmg",
        "\u{98ce}\u{5c5e}\u{6027}\u{4f24}\u{5bb3}\u{52a0}\u{6210}" => "wind_dmg",
        _ => return None,
    };
    Some(Stat {
        key: if percent {
            format!("{key}_")
        } else {
            key.to_owned()
        },
        value,
    })
}

fn disc(row: &Value) -> Option<Gear> {
    let main = disc_stat(&row["\u{4e3b}\u{5c5e}\u{6027}"])?;
    let rarity = field(row, "\u{54c1}\u{8d28}")?;
    let max = match rarity.as_str() {
        "S" => 15,
        "A" => 12,
        "B" => 9,
        _ => return None,
    };
    let subs = row["\u{526f}\u{5c5e}\u{6027}"].as_array()?;
    if subs.len() > 4 || number(row, "\u{6700}\u{5927}\u{7b49}\u{7ea7}")? != max {
        return None;
    }
    Some(Gear {
        set: field(row, "\u{540d}\u{79f0}")?,
        slot: number(row, "\u{69fd}\u{4f4d}")
            .filter(|s| (1..=6).contains(s))?
            .to_string(),
        level: number(row, "\u{7b49}\u{7ea7}").filter(|n| *n <= max)?,
        rarity,
        main: main.key,
        main_value: Some(main.value),
        stats: subs.iter().map(disc_stat).collect::<Option<_>>()?,
        owner: None,
        owner_unknown: true,
        locked: false,
    })
}

pub(super) fn discs(root: &Value) -> Option<Inventory> {
    let rows = root.as_array()?;
    if rows.is_empty() {
        return None;
    }
    Some(Inventory {
        screen: true,
        gear: rows.iter().map(disc).collect::<Option<_>>()?,
        ..Inventory::default()
    })
}

fn relic(row: &Value, set: String) -> Option<Gear> {
    let slot = field(row, "slot")?;
    if !matches!(
        slot.as_str(),
        "Head" | "Hands" | "Body" | "Feet" | "PlanarSphere" | "LinkRope"
    ) {
        return None;
    }
    let rarity = number(row, "rarity").filter(|n| (2..=5).contains(n))?;
    let stats: Vec<Stat> = serde_json::from_value(row["stats"].clone()).ok()?;
    if stats.len() > 4 || stats.iter().any(|s| s.key.is_empty() || s.value <= 0.0) {
        return None;
    }
    Some(Gear {
        set,
        slot,
        level: level(row, rarity * 3, 0)?,
        rarity: rarity.to_string(),
        main: field(row, "main")?,
        main_value: None,
        stats,
        owner: None,
        owner_unknown: true,
        locked: false,
    })
}

pub(super) fn reviewed(game: Game, root: &Value) -> Option<Inventory> {
    let items = root["items"].as_array()?;
    if root["version"] != 1 || root["game"] != game.key() || items.is_empty() {
        return None;
    }
    let max = if game == Game::Hsr { 80 } else { 60 };
    let mut result = Inventory {
        screen: true,
        ..Inventory::default()
    };
    for item in items {
        let key = field(item, "key")?;
        if !key.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        match item["kind"].as_str()? {
            "characters" => result.characters.push(Character {
                key,
                level: level(item, max, 1)?,
                rank: None,
                ascension: None,
                skills: Default::default(),
            }),
            "weapons" => result.weapons.push(Weapon {
                key,
                level: level(item, max, 1)?,
                rank: None,
                ascension: None,
                owner: None,
                owner_unknown: true,
                locked: false,
            }),
            "gear" if game == Game::Hsr => result.gear.push(relic(item, key)?),
            _ => return None,
        }
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::games::inventory;
    use serde_json::json;

    #[test]
    fn s_rank_scan_can_contain_only_unfinished_discs() {
        let mut file = json!([{
            "\u{540d}\u{79f0}":"Test", "\u{69fd}\u{4f4d}":1, "\u{54c1}\u{8d28}":"S",
            "\u{7b49}\u{7ea7}":0, "\u{6700}\u{5927}\u{7b49}\u{7ea7}":15,
            "\u{4e3b}\u{5c5e}\u{6027}":{"\u{751f}\u{547d}\u{503c}":550},
            "\u{526f}\u{5c5e}\u{6027}":[]
        }]);
        let (_, data) = inventory(Game::Zzz, &file).expect("unleveled disc");
        assert_eq!(data.gear.len(), 1);
        assert!(data.gear[0].level == 0 && data.gear[0].stats.is_empty());
        file[0]["\u{7b49}\u{7ea7}"] = json!(16);
        assert!(inventory(Game::Zzz, &file).is_none());
    }

    #[test]
    fn disc_scans_preserve_copies_and_units_and_reject_partial_rows() {
        let row = json!({"\u{5e8f}\u{53f7}":1,"\u{540d}\u{79f0}":"Test","\u{69fd}\u{4f4d}":5,"\u{54c1}\u{8d28}":"S","\u{7b49}\u{7ea7}":15,
            "\u{6700}\u{5927}\u{7b49}\u{7ea7}":15,"\u{4e3b}\u{5c5e}\u{6027}":{"\u{653b}\u{51fb}\u{529b}\u{767e}\u{5206}\u{6bd4}":"30%"},"\u{526f}\u{5c5e}\u{6027}":[{"\u{653b}\u{51fb}\u{529b}":19},{"\u{66b4}\u{51fb}\u{7387}":"2.4%"}]});
        let mut file = json!([row, row]);
        let (uid, data) = inventory(Game::Zzz, &file).expect("synthetic disc export");
        assert!(uid.is_none() && data.screen && !data.full_discs);
        assert_eq!(data.gear.len(), 2);
        let one = &data.gear[0];
        assert!(one.owner_unknown && one.main == "atk_" && one.main_value == Some(30.0));
        assert!(one.stats[0].key == "atk" && one.stats[1].key.ends_with('_'));
        assert!(one.stats[1].value == 2.4);
        assert!(inventory(Game::Hsr, &file).is_none());
        assert!(inventory(Game::Zzz, &json!([])).is_none());
        file[1]["\u{526f}\u{5c5e}\u{6027}"][0] = json!({"\u{653b}\u{51fb}\u{529b}":"NaN%"});
        assert!(inventory(Game::Zzz, &file).is_none());
        file[1] = json!({});
        assert!(inventory(Game::Zzz, &file).is_none());
    }

    #[test]
    fn reviewed_scans_keep_games_separate_and_validate_equipment() {
        let mut file = json!({"format":"Moongazer","version":1,"game":"hkrpg","items":[
            {"kind":"characters","key":"1","level":20},
            {"kind":"weapons","key":"2","level":40},
            {"kind":"gear","key":"3","slot":"Head","level":15,"rarity":"5","main":"hp",
             "stats":[{"key":"crit_rate_","value":3.2}]}
        ]});
        let (_, data) = inventory(Game::Hsr, &file).expect("reviewed inventory");
        assert!(data.screen && data.weapons[0].owner_unknown && data.gear[0].owner_unknown);
        assert_eq!(data.gear[0].stats.len(), 1);
        assert!(inventory(Game::Zzz, &file).is_none());
        file["items"][2]["level"] = json!(16);
        assert!(inventory(Game::Hsr, &file).is_none());
        file["game"] = json!("nap");
        file["items"].as_array_mut().expect("items").pop();
        assert!(inventory(Game::Zzz, &file).is_some());
        file["items"][1]["level"] = json!(61);
        assert!(inventory(Game::Zzz, &file).is_none());
    }
}
