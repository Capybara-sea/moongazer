// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The materials page: the items each account follows, kept by UID as the
//! planner, and an item's counts in the exports the account still keeps.

use std::collections::HashMap;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::snapshots::{SnapshotError, Storage};

pub(crate) fn key(uid: u64) -> String {
    format!("pinned-materials:{uid}")
}

/// The account's followed items, a JSON array of keys; `None` before its first save.
#[tauri::command]
pub async fn pinned_materials(
    storage: State<'_, Storage>,
    uid: u64,
) -> Result<Option<String>, SnapshotError> {
    storage.read_setting(&key(uid))
}

#[tauri::command]
pub async fn save_pinned_materials(
    storage: State<'_, Storage>,
    uid: u64,
    data: String,
) -> Result<(), SnapshotError> {
    storage.set_setting(&key(uid), &data)
}

/// The counts of `keys` in one kept export, in their order.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialCounts {
    id: i64,
    taken_at: i64,
    counts: Vec<f64>,
}

/// Only the materials are read; serde skips the rest of the export.
#[derive(Deserialize)]
struct Materials {
    #[serde(default)]
    materials: HashMap<String, serde_json::Value>,
}

/// The counts of `keys` in the kept exports of the snapshots `ids` (the
/// account's, as the page groups them), oldest first. Exports without
/// materials, or that do not parse, are left out, as the page leaves them
/// out; an item an export does not list counts 0, as Leyline leaves out what
/// is used up. The exports are parsed here, not on the page: a hundred of
/// them are over 100 MB of JSON.
#[tauri::command]
pub async fn material_history(
    storage: State<'_, Storage>,
    ids: Vec<i64>,
    keys: Vec<String>,
) -> Result<Vec<MaterialCounts>, SnapshotError> {
    // Read under the lock, parsed outside it: auto sync writes meanwhile.
    let kept = storage.with_db(|db| db.kept_exports(&ids))?;
    tauri::async_runtime::spawn_blocking(move || {
        let started = Instant::now();
        let exports = kept.len();
        let history: Vec<MaterialCounts> = kept
            .iter()
            .filter_map(|export| {
                let raw = export.inflate().ok()?;
                let parsed: Materials = serde_json::from_slice(&raw).ok()?;
                let numbers: HashMap<&str, f64> = parsed
                    .materials
                    .iter()
                    .filter_map(|(key, value)| Some((key.as_str(), value.as_f64()?)))
                    .collect();
                if numbers.is_empty() {
                    return None;
                }
                Some(MaterialCounts {
                    id: export.id,
                    taken_at: export.taken_at,
                    counts: keys
                        .iter()
                        .map(|key| numbers.get(key.as_str()).copied().unwrap_or(0.0))
                        .collect(),
                })
            })
            .collect();
        tracing::info!(
            exports,
            read = history.len(),
            keys = keys.len(),
            ms = started.elapsed().as_millis(),
            "material history read"
        );
        history
    })
    .await
    .map_err(|err| SnapshotError::Storage(err.to_string()))
}
