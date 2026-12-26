// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use tauri::State;

use crate::snapshots::{SnapshotError, Storage};

pub(crate) fn key(uid: u64) -> String {
    format!("loadouts:{uid}")
}

#[tauri::command]
pub async fn loadout_data(
    storage: State<'_, Storage>,
    uid: u64,
) -> Result<Option<String>, SnapshotError> {
    storage.read_setting(&key(uid))
}

#[tauri::command]
pub async fn save_loadout_data(
    storage: State<'_, Storage>,
    uid: u64,
    data: String,
) -> Result<(), SnapshotError> {
    storage.set_setting(&key(uid), &data)
}
