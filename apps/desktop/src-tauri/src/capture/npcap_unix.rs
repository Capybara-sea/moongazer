// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Npcap is a Windows packet-capture driver. Linux captures through
//! `AF_PACKET` and needs no driver, so these commands only tell the page
//! that there is nothing to install.

use serde::Serialize;

use super::service::AutoSync;

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
#[allow(
    dead_code,
    reason = "the Windows installer uses every variant; Linux only fails"
)]
pub enum NpcapError {
    Download(String),
    Unsigned,
    Declined,
    Failed(String),
    NotInstalled,
}

#[tauri::command]
pub async fn install_npcap() -> Result<(), NpcapError> {
    Err(NpcapError::Failed(
        "Npcap is only needed on Windows; Linux captures through AF_PACKET".to_owned(),
    ))
}

#[tauri::command]
pub fn open_npcap_page() -> Result<(), NpcapError> {
    tauri_plugin_opener::open_url("https://npcap.com/#download", None::<&str>)
        .map_err(|err| NpcapError::Failed(err.to_string()))
}

#[tauri::command]
pub fn check_npcap(_sync: tauri::State<'_, AutoSync>) -> bool {
    false
}
