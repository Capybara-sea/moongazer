// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! File imports for Star Rail and Zenless Zone Zero.

#[cfg(windows)]
pub mod disc_panel;
pub mod history;
#[cfg(windows)]
pub mod scanner;
#[cfg(windows)]
pub mod screen;
pub mod sync;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use account::games::{Game, Profile, Pull, field, inventory};
use chrono::{FixedOffset, NaiveDateTime};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use storage::GameSource;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::snapshots::{SnapshotError, Storage};

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ImportError {
    Read,
    InvalidFile,
    MissingGame,
    InvalidUid,
    Storage,
    Save,
    Changed,
    #[cfg(windows)]
    ScannerPackage,
    #[cfg(windows)]
    ScannerStart,
    #[cfg(windows)]
    NoScan,
    #[cfg(windows)]
    IncompleteScan,
}

#[derive(Serialize)]
pub struct Preview {
    uid: Option<u32>,
    screen: bool,
    #[serde(rename = "below15")]
    below_15: usize,
    characters: usize,
    weapons: usize,
    gear: usize,
    pulls: usize,
    #[serde(rename = "fullDiscs")]
    full_discs: bool,
}

#[derive(Serialize)]
pub struct Picked {
    ticket: u32,
    series: bool,
    accounts: Vec<Preview>,
}

#[derive(Clone)]
enum Source {
    File(PathBuf),
    // Temporary scanner output is removed as soon as the preview is ready.
    Scan(std::sync::Arc<str>),
}

struct Selection {
    source: Source,
    digest: [u8; 32],
    ticket: u32,
    anonymous: bool,
}

/// Only a native picker can name a file for automatic imports.
#[derive(Default)]
pub struct Selections {
    files: Mutex<HashMap<Game, Selection>>,
    #[cfg(windows)]
    scan: Mutex<Option<scanner::Scan>>,
}

fn pull(value: &Value, zone: FixedOffset) -> Option<Pull> {
    let id = field(value, "id")?;
    if id.len() > 19 || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let when = NaiveDateTime::parse_from_str(value["time"].as_str()?, "%Y-%m-%d %H:%M:%S").ok()?;
    Some(Pull {
        id,
        banner: field(value, "gacha_type")?,
        item: field(value, "item_id")?,
        time: when.and_local_timezone(zone).single()?.timestamp_millis(),
        rank: field(value, "rank_type").and_then(|s| s.parse().ok()),
        extra: ["name", "item_type", "gacha_id", "count"]
            .into_iter()
            .filter_map(|key| Some((key.to_owned(), field(value, key)?)))
            .collect(),
    })
}

fn parse(game: Game, text: &str) -> Result<Vec<Profile>, ImportError> {
    use ImportError::{InvalidFile, InvalidUid, MissingGame};
    let root: Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| InvalidFile)?;
    if root.get("info").is_none() {
        if (game == Game::Hsr && (root["format"] == "ZOOD" || root.get("schema_version").is_some()))
            || (game == Game::Zzz && root.get("light_cones").is_some())
        {
            return Err(MissingGame);
        }
        let (uid, inventory) = inventory(game, &root).ok_or(InvalidFile)?;
        return Ok(vec![Profile {
            uid: uid.unwrap_or_default(),
            inventory,
            ..Profile::default()
        }]);
    }
    if !root["info"]["version"]
        .as_str()
        .is_some_and(|v| v.starts_with("v4."))
    {
        return Err(InvalidFile);
    }
    let entries = root[game.key()].as_array().ok_or(MissingGame)?;
    let mut accounts = Vec::new();
    for entry in entries {
        let uid = field(entry, "uid")
            .and_then(|s| s.parse::<u32>().ok())
            .filter(|n| *n != 0)
            .ok_or(InvalidUid)?;
        let zone = field_zone(&entry["timezone"]).ok_or(InvalidFile)?;
        let rows = entry["list"].as_array().ok_or(InvalidFile)?;
        if rows.is_empty() {
            continue;
        }
        let pulls = rows
            .iter()
            .map(|row| pull(row, zone))
            .collect::<Option<Vec<_>>>()
            .ok_or(InvalidFile)?;
        accounts.push(Profile {
            uid,
            pulls,
            timezone: Some(zone.local_minus_utc() / 3600),
            lang: field(entry, "lang"),
            ..Profile::default()
        });
    }
    if accounts.is_empty() {
        return Err(MissingGame);
    }
    Ok(accounts)
}

fn field_zone(timezone: &Value) -> Option<FixedOffset> {
    let hours = i32::try_from(timezone.as_i64()?).ok()?;
    FixedOffset::east_opt(hours.checked_mul(3600)?)
}

#[tauri::command]
pub async fn pick_game_file(
    app: AppHandle,
    selections: State<'_, Selections>,
    game: Game,
) -> Result<Option<Picked>, ImportError> {
    let mut dialog = app.dialog().file().add_filter("JSON", &["json"]);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    let Some(file) = dialog.blocking_pick_file() else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|_| ImportError::Read)?;
    preview(&selections, game, path).map(Some)
}

fn preview(selections: &Selections, game: Game, path: PathBuf) -> Result<Picked, ImportError> {
    if path
        .file_name()
        .is_some_and(|n| n.eq_ignore_ascii_case("export.partial.json"))
    {
        return Err(ImportError::InvalidFile);
    }
    let text = std::fs::read_to_string(&path).map_err(|_| ImportError::Read)?;
    make_preview(selections, game, Some(path), text)
}

fn make_preview(
    selections: &Selections,
    game: Game,
    path: Option<PathBuf>,
    text: String,
) -> Result<Picked, ImportError> {
    let accounts: Vec<_> = parse(game, &text)?
        .into_iter()
        .map(|p| Preview {
            uid: (p.uid != 0).then_some(p.uid),
            screen: p.inventory.screen,
            below_15: p
                .inventory
                .gear
                .iter()
                .filter(|g| {
                    game == Game::Zzz && matches!(g.rarity.as_str(), "S" | "4") && g.level < 15
                })
                .count(),
            characters: p.inventory.characters.len(),
            weapons: p.inventory.weapons.len(),
            gear: p.inventory.gear.len(),
            pulls: p.pulls.len(),
            full_discs: p.inventory.full_discs,
        })
        .collect();
    let series = game == Game::Hsr
        && path.as_deref().is_some_and(sync::archive_name)
        && accounts
            .first()
            .is_some_and(|a| a.uid.is_some() && a.pulls == 0);
    let digest = Sha256::digest(text.as_bytes()).into();
    let source = match path {
        Some(path) => Source::File(path),
        None if game == Game::Zzz && matches!(&accounts[..], [a] if a.screen && a.gear > 0) => {
            Source::Scan(text.into())
        }
        None => return Err(ImportError::InvalidFile),
    };
    let mut pending = selections.files.lock().unwrap_or_else(|e| e.into_inner());
    let ticket = pending.get(&game).map_or(1, |s| s.ticket.wrapping_add(1));
    let anonymous = accounts.first().is_some_and(|a| a.uid.is_none());
    pending.insert(
        game,
        Selection {
            source,
            digest,
            ticket,
            anonymous,
        },
    );
    Ok(Picked {
        ticket,
        series,
        accounts,
    })
}

fn selected(game: Game, text: &str, index: usize, uid: u32) -> Result<Profile, ImportError> {
    let mut profile = parse(game, text)?
        .into_iter()
        .nth(index)
        .ok_or(ImportError::InvalidFile)?;
    if uid == 0 || (profile.uid != 0 && profile.uid != uid) {
        return Err(ImportError::InvalidUid);
    }
    profile.uid = uid;
    Ok(profile)
}

#[tauri::command]
pub async fn import_game_file(
    storage: State<'_, Storage>,
    selections: State<'_, Selections>,
    game: Game,
    ticket: u32,
    index: usize,
    uid: u32,
    watch: bool,
) -> Result<usize, ImportError> {
    confirm(&storage, &selections, game, ticket, index, uid, watch)
}

fn confirm(
    storage: &Storage,
    selections: &Selections,
    game: Game,
    ticket: u32,
    index: usize,
    uid: u32,
    watch: bool,
) -> Result<usize, ImportError> {
    let (source, digest, anonymous) = selections
        .files
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&game)
        .filter(|s| s.ticket == ticket)
        .map(|s| (s.source.clone(), s.digest, s.anonymous))
        .ok_or(ImportError::Changed)?;
    let text: std::sync::Arc<str> = match &source {
        Source::Scan(data) => data.clone(),
        Source::File(path) => std::fs::read_to_string(path)
            .map_err(|_| ImportError::Read)?
            .into(),
    };
    if <[u8; 32]>::from(Sha256::digest(text.as_bytes())) != digest {
        return Err(ImportError::Changed);
    }
    let profile = selected(game, &text, index, uid)?;
    let source = if watch {
        let Source::File(path) = source else {
            return Err(ImportError::InvalidFile);
        };
        if !profile.pulls.is_empty() || profile.inventory.screen {
            return Err(ImportError::InvalidFile);
        }
        Some(GameSource {
            uid,
            path,
            digest,
            anonymous,
        })
    } else {
        None
    };
    let now = crate::snapshots::now_ms();
    storage
        .with_db(|db| db.save_game_profile(game, profile, now, source.as_ref()))
        .map_err(|_| ImportError::Storage)
}

#[tauri::command]
pub async fn game_profiles(
    storage: State<'_, Storage>,
    game: Game,
) -> Result<Vec<Profile>, SnapshotError> {
    storage.with_db(|db| db.game_profiles(game))
}

#[tauri::command]
pub async fn delete_game_profile(
    storage: State<'_, Storage>,
    game: Game,
    uid: u32,
) -> Result<(), SnapshotError> {
    storage.with_db(|db| db.delete_game_profile(game, uid))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixed_uigf_preserves_ids_and_uses_each_server_offset() {
        let row = serde_json::json!({"id":"9999999999999999999","time":"2026-01-01 08:00:00","gacha_type":"11","item_id":"1"});
        let file = serde_json::json!({"info":{"version":"v4.2"},
            "hk4e":[{}],
            "hkrpg":[{"uid":"1","timezone":8,"list":[row]},{"uid":2,"timezone":-5,"list":[row]}],
            "nap":[{"uid":1,"timezone":1,"list":[row,row]}]})
        .to_string();
        let hsr = parse(Game::Hsr, &file).expect("synthetic file");
        let zzz = selected(Game::Zzz, &file, 0, 1).expect("synthetic file");
        assert_eq!(hsr.len(), 2);
        assert_eq!(zzz.pulls.len(), 2);
        assert_eq!(hsr[0].pulls[0].id.len(), 19);
        assert_eq!(hsr[1].pulls[0].time - hsr[0].pulls[0].time, 13 * 3600000);
        assert!(selected(Game::Hsr, &file, 0, 2).is_err());
        assert!(
            parse(
                Game::Hsr,
                &file.replace("9999999999999999999", "10000000000000000000")
            )
            .is_err()
        );
        assert!(parse(Game::Hsr, &file.replace("2026-01-01", "2026-02-30")).is_err());
        assert!(parse(Game::Zzz, &file.replace("v4.2", "v3.0")).is_err());
    }

    #[test]
    fn zood_needs_an_explicit_account() {
        let file = r#"{"format":"ZOOD","version":1,"characters":[{"key":"Fake","level":10}]}"#;
        assert!(selected(Game::Zzz, file, 0, 0).is_err());
        assert!(selected(Game::Zzz, file, 0, 1).is_ok());
        assert!(parse(Game::Hsr, file).is_err());
    }

    #[test]
    fn inventories_and_history_reach_the_same_profile_in_each_game() {
        use serde_json::json;

        let mut db = storage::Db::open_in_memory().expect("empty database");
        let hsr = json!({
            "source":"HSR-Scanner","version":4,"metadata":{"uid":"1"},
            "characters":[{"id":"1","level":10}],
            "light_cones":[{"id":"2","location":"1","level":1}],
            "relics":[{"set_id":"3","slot":"Head","level":0,"rarity":5,"mainstat":"HP","substats":[]}]
        });
        let zzz = json!({
            "format":"ZOOD","version":1,
            "characters":[{"key":"Fake","level":20}],
            "wengines":[{"key":"Test","location":"Fake","level":10}],
            "discs":[{"setKey":"Demo","slotKey":1,"level":0,"rarity":"S","mainStatKey":"hp","substats":[]}]
        });
        let row = json!({"id":"1","time":"2026-01-01 08:00:00","gacha_type":"1","item_id":"1"});
        let history = json!({
            "info":{"version":"v4.0"},
            "hkrpg":[{"uid":1,"timezone":8,"list":[row]}],
            "nap":[{"uid":1,"timezone":8,"list":[row]}]
        })
        .to_string();
        for (game, file) in [(Game::Hsr, hsr), (Game::Zzz, zzz)] {
            let data = selected(game, &file.to_string(), 0, 1).expect("synthetic inventory");
            db.import_game_profile(game, data, 1000).expect("inventory");
            for count in [1, 0] {
                let data = selected(game, &history, 0, 1).expect("synthetic history");
                assert_eq!(
                    db.import_game_profile(game, data, 2000).expect("history"),
                    count
                );
            }
            let saved = db.game_profiles(game).expect("read profiles");
            assert_eq!(saved.len(), 1);
            let profile = serde_json::to_value(&saved[0]).expect("IPC payload");
            for field in ["characters", "weapons", "gear"] {
                assert_eq!(
                    profile["inventory"][field].as_array().expect("items").len(),
                    1
                );
            }
            assert_eq!(profile["pulls"].as_array().expect("history").len(), 1);
            assert!(profile["pulls"][0]["id"].is_string());
            assert!(profile["inventoryAt"].is_number() && profile["pullsAt"].is_number());
        }
    }
}
