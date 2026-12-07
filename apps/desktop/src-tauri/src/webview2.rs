// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Installing a missing or outdated WebView2 runtime. The installer handles a
//! missing one itself, but the portable build can land on an older Windows 10
//! without it; and a runtime whose updates were stopped (one PC's stayed at
//! 100, 2026-12-02) shows only the page's background.
//!
//! The check runs before Tauri starts, so the user sees one question instead
//! of Tauri's own English error. On yes, Microsoft's bootstrapper is
//! downloaded with the curl.exe that ships with Windows 10 1803 and later,
//! run, and the app restarts itself. Any failure falls back to a dialog with
//! the download link.

use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, ensure};

use crate::{text, win};

/// Microsoft's permanent link to the Evergreen bootstrapper.
const BOOTSTRAPPER_URL: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
/// The oldest runtime the page runs on: Tailwind 4 needs Chromium 111, and the linear() easing of the springs needs 113.
const MIN_MAJOR: u32 = 113;
/// Keeps curl.exe from flashing a console window.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// False when the app has to quit: the runtime is missing or too old, and
/// either the user declined, the install failed, or it succeeded and a fresh
/// instance started.
pub fn check() -> bool {
    let text = text::text();
    let question = match tauri::webview_version() {
        Ok(version) if major(&version).is_none_or(|major| major >= MIN_MAJOR) => return true,
        Ok(version) => text.webview2_outdated.replace("{version}", &version),
        Err(_) => text.webview2_ask.to_owned(),
    };
    if win::ask(text.app_name, &question) && install_and_restart().is_err() {
        win::error_box(text.app_name, text.webview2_manual);
    }
    false
}

fn install_and_restart() -> Result<()> {
    let setup = std::env::temp_dir().join("MicrosoftEdgeWebview2Setup.exe");
    let installed = download_and_run(&setup);
    // Best effort: a leftover installer in %TEMP% is harmless.
    let _ = std::fs::remove_file(&setup);
    installed?;
    Command::new(std::env::current_exe()?).spawn()?;
    Ok(())
}

fn download_and_run(setup: &Path) -> Result<()> {
    let system_root = std::env::var_os("SystemRoot").context("SystemRoot is not set")?;
    let curl = PathBuf::from(system_root).join("System32").join("curl.exe");
    // No window is open yet, so a stalled download must not hang silently.
    let status = Command::new(curl)
        .args([
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--proto",
            "=https",
            "--connect-timeout",
            "15",
            "--max-time",
            "300",
        ])
        .arg("--output")
        .arg(setup)
        .arg(BOOTSTRAPPER_URL)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .context("running curl.exe")?;
    ensure!(
        status.success(),
        "downloading the bootstrapper failed ({status})"
    );
    let status = Command::new(setup)
        .status()
        .context("running the bootstrapper")?;
    ensure!(status.success(), "the bootstrapper failed ({status})");
    Ok(())
}

/// The major version of a runtime version such as `100.0.1185.36`.
fn major(version: &str) -> Option<u32> {
    version.split('.').next()?.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_runtime_version_is_read_by_its_major_number() {
        assert_eq!(major("100.0.1185.36"), Some(100));
        assert_eq!(major("142.0.3595.53"), Some(142));
        assert_eq!(major("beta"), None);
    }
}
