// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! A single game and account per file, using the same UIGF envelope and save dialog as wishes.

use account::games::{Game, Profile};
use serde_json::{Value, json};
use tauri::{AppHandle, State};

use super::ImportError;
use crate::snapshots::Storage;
use crate::wishes::{self, Exported};

fn to_uigf(game: Game, profile: &Profile, exported_at: i64, version: &str) -> String {
    // For profiles without the source offset, write UTC so instants still round-trip.
    let zone = i64::from(profile.timezone.unwrap_or_default());
    let list: Vec<_> = profile
        .pulls
        .iter()
        .map(|p| {
            let mut row = json!({
                "id": p.id,
                "gacha_type": p.banner,
                "item_id": p.item,
                "time": wishes::format_time(p.time, zone),
                "count": "1",
            });
            if let Some(rank) = p.rank {
                row["rank_type"] = json!(rank.to_string());
            }
            for (key, value) in &p.extra {
                row[key] = json!(value);
            }
            row
        })
        .collect();
    let mut entry = json!({
        "uid": profile.uid.to_string(),
        "timezone": zone,
        "list": list,
    });
    if let Some(lang) = &profile.lang {
        entry["lang"] = json!(lang);
    }
    let mut file = json!({"info":wishes::uigf_info(exported_at,version)});
    file[game.key()] = Value::Array(vec![entry]);
    file.to_string()
}

#[tauri::command]
pub async fn export_game_history(
    app: AppHandle,
    storage: State<'_, Storage>,
    game: Game,
    uid: u32,
    file_name: String,
) -> Result<Option<Exported>, ImportError> {
    let profile = storage
        .with_db(|db| db.game_profile(game, uid))
        .map_err(|_| ImportError::Storage)?
        .filter(|p| !p.pulls.is_empty())
        .ok_or(ImportError::MissingGame)?;
    let version = app.package_info().version.to_string();
    let json = to_uigf(game, &profile, wishes::now_ms() / 1000, &version);
    wishes::save_uigf(&app, &file_name, &json, profile.pulls.len()).map_err(|_| ImportError::Save)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::games::selected;

    #[test]
    fn both_games_round_trip_without_other_accounts_or_games() {
        let row = json!({"id":"9999999999999999999","time":"2026-01-01 23:59:59",
            "gacha_type":"1","item_id":"1","rank_type":"4","name":"Fake","gacha_id":"2",
            "item_type":"Test","count":"1","unrelated":"skip"});
        let file = json!({"info":{"version":"v4.2"},
            "hkrpg":[{"uid":"1","timezone":-5,"lang":"en-us","list":[row]},{"uid":"2","timezone":1,"list":[row]}],
            "nap":[{"uid":1,"timezone":8,"list":[row]}]}).to_string();
        for game in [Game::Hsr, Game::Zzz] {
            let before = selected(game, &file, 0, 1).expect("synthetic export");
            let json = to_uigf(game, &before, 0, "test");
            let raw: Value = serde_json::from_str(&json).expect("exported JSON");
            assert_eq!(raw.as_object().expect("file").len(), 2);
            assert_eq!(raw[game.key()].as_array().expect("accounts").len(), 1);
            assert!(raw[game.key()][0]["list"][0].get("unrelated").is_none());
            let after = selected(game, &json, 0, 1).expect("reimport");
            assert!(before.timezone == after.timezone && before.lang == after.lang);
            assert_eq!(after.pulls.len(), 1);
            let (a, b) = (&before.pulls[0], &after.pulls[0]);
            assert!(a.id == b.id && a.time == b.time && a.rank == b.rank);
            assert!(a.extra == b.extra && b.extra.len() == 4);
        }
    }
}
