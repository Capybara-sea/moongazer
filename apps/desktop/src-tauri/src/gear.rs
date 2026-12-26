// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The artifact builds a player keeps for an account's characters, with the
//! order they are geared in: one JSON document per account, which the page
//! writes and checks. Kept by UID, as the planner.

use tauri::State;

use crate::snapshots::{SnapshotError, Storage};

pub(crate) fn key(uid: u64) -> String {
    format!("gear:{uid}")
}

/// The account's builds; `None` before its first save.
#[tauri::command]
pub async fn gear_data(
    storage: State<'_, Storage>,
    uid: u64,
) -> Result<Option<String>, SnapshotError> {
    storage.read_setting(&key(uid))
}

#[tauri::command]
pub async fn save_gear_data(
    storage: State<'_, Storage>,
    uid: u64,
    data: String,
) -> Result<(), SnapshotError> {
    storage.set_setting(&key(uid), &data)?;
    tracing::info!(bytes = data.len(), "gear builds saved");
    Ok(())
}
