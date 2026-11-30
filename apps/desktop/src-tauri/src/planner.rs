// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The planner's goals: one JSON document per account, which the page
//! writes and checks. Kept by UID, as the page's account token changes when
//! the account's first snapshot is deleted.

use tauri::State;

use crate::hutao::planning::Catalog;
use crate::snapshots::{SnapshotError, Storage};

pub(crate) use storage::planner_key as key;

/// The account's planner; `None` before its first save.
#[tauri::command]
pub async fn planner_data(
    storage: State<'_, Storage>,
    uid: u64,
    hutao: Catalog,
) -> Result<Option<String>, SnapshotError> {
    storage
        .with_db(|db| db.planner_with_hutao(uid, |project, entries| hutao.goals(project, entries)))
}

#[tauri::command]
pub async fn hutao_planner_uids(storage: State<'_, Storage>) -> Result<Vec<u64>, SnapshotError> {
    storage.with_db(|db| db.hutao_planner_uids())
}

#[tauri::command]
pub async fn save_planner_data(
    storage: State<'_, Storage>,
    uid: u64,
    data: String,
) -> Result<(), SnapshotError> {
    storage.set_setting(&key(uid), &data)?;
    tracing::info!(bytes = data.len(), "planner saved");
    Ok(())
}
