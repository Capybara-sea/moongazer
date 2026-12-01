// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Desktop preferences for the capture service owned by Core.

use moongazer_headless::api::Command;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State};

use crate::core_service::{self, SYNC_AUTO_START, SYNC_GRANT, WISH_AUTO_READ};
use crate::snapshots::{SnapshotError, Storage};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSettings {
    auto_start: bool,
    wish_auto_read: bool,
    grant: bool,
}

#[tauri::command]
pub fn sync_settings(storage: State<'_, Storage>) -> SyncSettings {
    SyncSettings {
        auto_start: storage.setting(SYNC_AUTO_START).as_deref() == Some("true"),
        wish_auto_read: storage.setting(WISH_AUTO_READ).as_deref() == Some("true"),
        grant: storage.setting(SYNC_GRANT).as_deref() != Some("false"),
    }
}

#[tauri::command]
pub async fn sync_grant() -> Value {
    core_service::request(Command::DesktopGrant)
        .await
        .unwrap_or_else(|_| json!({"available":true,"state":null}))
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum GrantError {
    SyncOn,
    Declined,
    Failed(String),
}

#[tauri::command]
pub async fn set_sync_grant(app: AppHandle, on: bool) -> Result<(), GrantError> {
    if !on {
        core_service::request(Command::DesktopRevokeGrant)
            .await
            .map_err(|error| match error {
                SnapshotError::Storage(code) if code == "sync_on" => GrantError::SyncOn,
                SnapshotError::Storage(code) if code == "declined" => GrantError::Declined,
                _ => GrantError::Failed(format!("{error:?}")),
            })?;
    }
    app.state::<Storage>()
        .set_setting(SYNC_GRANT, &on.to_string())
        .map_err(|err| GrantError::Failed(format!("{err:?}")))
}

#[tauri::command]
pub fn set_sync_auto_start(storage: State<'_, Storage>, on: bool) -> Result<(), SnapshotError> {
    storage.set_setting(SYNC_AUTO_START, &on.to_string())
}

#[tauri::command]
pub async fn set_wish_auto_read(
    storage: State<'_, Storage>,
    on: bool,
) -> Result<(), SnapshotError> {
    match core_service::request(Command::DesktopWishAutoRead { on }).await {
        Ok(_) => {}
        Err(error) if core_service::offline(&error) => {}
        Err(error) => return Err(error),
    }
    storage.set_setting(WISH_AUTO_READ, &on.to_string())
}
