// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Installing Npcap for the player. Its license lets nobody else ship it or
//! install it silently, so this fetches the installer from npcap.com, checks
//! Nmap Software signed it, and opens it for the player to click through.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::Context;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::core_service;
use crate::win;
use moongazer_headless::{api::Command, npcap_installed};

const INSTALLER: &str = "https://npcap.com/dist/npcap-1.90.exe";
/// Where the player downloads it themselves when ours is too slow.
const DOWNLOAD_PAGE: &str = "https://npcap.com/#download";
const SIGNER: &str = "Nmap Software LLC";
const TIMEOUT: Duration = Duration::from_secs(300);
/// Tells the page what the install is doing: "downloading", "installing".
const EVENT: &str = "npcap-install";

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum NpcapError {
    Download(String),
    /// The file was not signed by Nmap Software; it was deleted.
    Unsigned,
    /// The elevation prompt was answered no.
    Declined,
    Failed(String),
    /// The installer closed without installing.
    NotInstalled,
}

#[tauri::command]
pub async fn install_npcap(app: AppHandle) -> Result<(), NpcapError> {
    let _ = app.emit(EVENT, "downloading");
    let file = download(&app).await.map_err(|err| {
        tracing::warn!(error = %format!("{err:#}"), "the Npcap installer did not download");
        NpcapError::Download(format!("{err:#}"))
    })?;
    let owner = app
        .get_webview_window("main")
        .and_then(|window| window.hwnd().ok())
        .map(|handle| handle.0 as isize);
    let shown = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let result = install(&file, owner, &shown);
        let _ = std::fs::remove_file(&file);
        result
    })
    .await
    .map_err(|err| NpcapError::Failed(err.to_string()))?;
    match &result {
        Ok(()) => {
            tracing::info!("npcap installed");
            let _ = core_service::request(Command::DesktopNpcapInstalled).await;
        }
        Err(err) => tracing::warn!(error = ?err, "npcap not installed"),
    }
    result
}

async fn download(app: &AppHandle) -> anyhow::Result<PathBuf> {
    // reqwest is built without a crypto provider; the first install wins.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder().timeout(TIMEOUT).build()?;
    let bytes = client
        .get(INSTALLER)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    let dir = app.path().app_cache_dir()?;
    std::fs::create_dir_all(&dir).context("creating the cache folder")?;
    let file = dir.join("npcap-setup.exe");
    std::fs::write(&file, &bytes).context("saving the installer")?;
    tracing::info!(bytes = bytes.len(), "npcap installer downloaded");
    Ok(file)
}

fn install(file: &Path, owner: Option<isize>, app: &AppHandle) -> Result<(), NpcapError> {
    // Installed from npcap.com by hand while this one downloaded.
    if npcap_installed() {
        return Ok(());
    }
    if !win::trust::signed_by(file, SIGNER) {
        return Err(NpcapError::Unsigned);
    }
    let _ = app.emit(EVENT, "installing");
    let installer = match win::capture::run_installer(file, owner) {
        Ok(installer) => installer,
        Err(win::capture::ElevateError::Declined) => return Err(NpcapError::Declined),
        Err(win::capture::ElevateError::Failed(err)) => {
            return Err(NpcapError::Failed(err.to_string()));
        }
    };
    // The player takes as long as they like.
    while win::capture::exit_code(&installer.process, Duration::from_secs(1)).is_none() {}
    if npcap_installed() {
        Ok(())
    } else {
        Err(NpcapError::NotInstalled)
    }
}

#[tauri::command]
pub fn open_npcap_page() -> Result<(), NpcapError> {
    tauri_plugin_opener::open_url(DOWNLOAD_PAGE, None::<&str>)
        .map_err(|err| NpcapError::Failed(err.to_string()))
}

/// Whether Npcap is installed now; when it is, a failed capture retries.
#[tauri::command]
pub async fn check_npcap() -> bool {
    let installed = npcap_installed();
    if installed {
        let _ = core_service::request(Command::DesktopNpcapInstalled).await;
    }
    installed
}
