// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Starting with the session. Linux has no Run key, and the page hides this
//! setting: a desktop entry would need a session-specific autostart folder,
//! while the Windows wording ("Start with Windows") would be wrong here.
//! The commands stay registered so an old page cannot break on a missing one.

use std::ffi::OsStr;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

/// Starts into the tray.
const FLAG: &str = "--autostart";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Startup {
    Off,
    Tray,
    Window,
}

/// Whether the session started the program into the tray; `args` include the program's own name.
pub fn launched<S: AsRef<OsStr>>(args: impl IntoIterator<Item = S>) -> bool {
    args.into_iter()
        .nth(1)
        .is_some_and(|arg| arg.as_ref() == FLAG)
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum StartupError {
    Unsupported(String),
}

#[tauri::command]
pub fn start_with_windows(_app: AppHandle) -> Result<Startup, StartupError> {
    Ok(Startup::Off)
}

#[tauri::command]
pub fn set_start_with_windows(_app: AppHandle, _startup: Startup) -> Result<(), StartupError> {
    Err(StartupError::Unsupported(
        "starting with the desktop is not available on Linux".to_owned(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_flag_in_first_place_starts_into_the_tray() {
        assert!(launched(["App", FLAG]));
        assert!(!launched(["App"]));
        assert!(!launched(["App", "--other", FLAG]));
    }
}
