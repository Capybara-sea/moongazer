// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use tauri::State;

use crate::snapshots::{SnapshotError, Storage};

pub(crate) fn key(uid: Option<u64>) -> String {
    uid.map_or_else(
        || "recipes:guest".to_owned(),
        |uid| format!("recipes:{uid}"),
    )
}

#[tauri::command]
pub async fn recipe_plan(
    storage: State<'_, Storage>,
    uid: Option<u64>,
) -> Result<Option<String>, SnapshotError> {
    storage.read_setting(&key(uid))
}

#[tauri::command]
pub async fn save_recipe_plan(
    storage: State<'_, Storage>,
    uid: Option<u64>,
    data: String,
) -> Result<(), SnapshotError> {
    storage.set_setting(&key(uid), &data)
}
