// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Auto sync's settings, kept in the database because the app reads them
//! before the page loads. Stored as JSON values.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use super::grant::{self, Grant, Job};
use super::service::{AutoSync, Phase, needs_elevation};
use crate::snapshots::{SnapshotError, Storage};
use crate::win::ElevateError;

/// Starts auto sync with the app. Off by default: it asks for elevation.
const AUTO_START: &str = "sync.autoStart";
/// Starts the sync helper through its task (see `grant`). On by default: the
/// first start's elevation prompt then allows it, as the settings say.
const GRANT: &str = "sync.grant";
/// The last start asked for the grant and could not set it up.
const GRANT_FAILED: &str = "sync.grantFailed";
/// Captures with raw sockets, set once a PC turned out to need it.
const COMPATIBLE: &str = "sync.compatibleCapture";
/// Has pktmon capture on the network interfaces only, set once a PC lost a
/// login to the copies the components stacked on them report.
const NARROW: &str = "sync.narrowCapture";
const ETW: &str = "sync.etwCapture";
/// The way of capturing the player picked; `auto` when never picked.
const METHOD: &str = "sync.captureMethod";
/// Reads the wish history when the game's history opens. Off by default: it
/// sends the game's key to the game's API.
const WISH_AUTO_READ: &str = "wishes.autoRead";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSettings {
    auto_start: bool,
    wish_auto_read: bool,
    grant: bool,
    capture_method: Method,
    npcap_installed: bool,
    /// Npcap captures only with administrator rights on this PC.
    npcap_admin_only: bool,
}

/// How to capture. `Auto` starts on pktmon and moves on its own when a PC
/// needs it; the others stay where the player put them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Method {
    #[default]
    Auto,
    Pktmon,
    /// Raw sockets, or pktmon's ETW path when they bring nothing.
    Compatible,
    Npcap,
}

fn read_method(storage: &Storage) -> Method {
    storage
        .setting(METHOD)
        .and_then(|value| serde_json::from_str(&value).ok())
        .unwrap_or_default()
}

pub fn capture_method(app: &AppHandle) -> Method {
    read_method(&app.state::<Storage>())
}

fn flag(app: &AppHandle, key: &str) -> bool {
    app.state::<Storage>().setting(key).as_deref() == Some("true")
}

fn grant_on(storage: &Storage) -> bool {
    storage.setting(GRANT).as_deref() != Some("false")
}

/// The grant starts should use, when it is on and this user can have one. Not
/// one whose copy other programs could replace, even when it was set up before.
pub fn grant(app: &AppHandle) -> Option<Grant> {
    if !grant_on(&app.state::<Storage>()) {
        return None;
    }
    let grant = Grant::for_user(&app.config().identifier, Job::Sync)?;
    if !grant.protected() {
        tracing::warn!("other programs can replace the folder for the copy; sync keeps asking");
        return None;
    }
    Some(grant)
}

pub fn set_grant_failed(app: &AppHandle, failed: bool) {
    if let Err(err) = app
        .state::<Storage>()
        .set_setting(GRANT_FAILED, &failed.to_string())
    {
        tracing::error!(error = ?err, "saving whether the grant failed failed");
    }
}

pub fn auto_start(app: &AppHandle) -> bool {
    flag(app, AUTO_START)
}

pub fn compatible_capture(app: &AppHandle) -> bool {
    flag(app, COMPATIBLE)
}

pub fn wish_auto_read(app: &AppHandle) -> bool {
    flag(app, WISH_AUTO_READ)
}

pub fn set_compatible_capture(app: &AppHandle, on: bool) {
    if let Err(err) = app
        .state::<Storage>()
        .set_setting(COMPATIBLE, &on.to_string())
    {
        tracing::error!(error = ?err, "saving the compatible capture setting failed");
    }
}

pub fn narrow_capture(app: &AppHandle) -> bool {
    flag(app, NARROW)
}

pub fn set_narrow_capture(app: &AppHandle, on: bool) {
    if let Err(err) = app.state::<Storage>().set_setting(NARROW, &on.to_string()) {
        tracing::error!(error = ?err, "saving the narrow capture setting failed");
    }
}

pub fn etw_capture(app: &AppHandle) -> bool {
    flag(app, ETW)
}

pub fn set_etw_capture(app: &AppHandle, on: bool) {
    if let Err(err) = app.state::<Storage>().set_setting(ETW, &on.to_string()) {
        tracing::error!(error = ?err, "saving the ETW capture setting failed");
    }
}

#[tauri::command]
pub fn sync_settings(storage: State<'_, Storage>) -> SyncSettings {
    SyncSettings {
        auto_start: storage.setting(AUTO_START).as_deref() == Some("true"),
        wish_auto_read: storage.setting(WISH_AUTO_READ).as_deref() == Some("true"),
        grant: grant_on(&storage),
        capture_method: read_method(&storage),
        npcap_installed: super::backend::npcap_installed(),
        npcap_admin_only: super::backend::npcap_admin_only(),
    }
}

/// Whether this user can have the grant, and how it stands.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GrantInfo {
    available: bool,
    /// Null when it could not be read.
    state: Option<grant::State>,
    failure: Option<GrantFailure>,
}

/// Why starts keep asking for elevation.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum GrantFailure {
    /// Other programs can replace Program Files, or that cannot be told.
    Unprotected,
    /// This folder for the copy holds files that are not the grant's.
    Folder { path: String },
    /// The last start could not set the grant up.
    Other,
}

fn grant_failure(
    state: Option<grant::State>,
    failed: bool,
    foreign: Option<PathBuf>,
    protected: bool,
) -> Option<GrantFailure> {
    if !protected {
        return Some(GrantFailure::Unprotected);
    }
    if state == Some(grant::State::Ready) && !failed {
        return None;
    }
    match foreign {
        Some(folder) => Some(GrantFailure::Folder {
            path: folder.display().to_string(),
        }),
        None => failed.then_some(GrantFailure::Other),
    }
}

#[tauri::command]
pub async fn sync_grant(app: AppHandle) -> GrantInfo {
    let read = move || match Grant::for_user(&app.config().identifier, Job::Sync) {
        Some(grant) => {
            let state = grant.state().ok();
            let foreign = grant.foreign_folder().ok().flatten();
            GrantInfo {
                available: true,
                state,
                failure: grant_failure(state, flag(&app, GRANT_FAILED), foreign, grant.protected()),
            }
        }
        None => GrantInfo {
            available: false,
            state: None,
            failure: None,
        },
    };
    // Compares two copies of the exe, tens of MB.
    tauri::async_runtime::spawn_blocking(read)
        .await
        .unwrap_or(GrantInfo {
            available: false,
            state: None,
            failure: None,
        })
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum GrantError {
    /// The copy may be running: sync has to stop first.
    SyncOn,
    /// The elevation prompt was answered no.
    Declined,
    Failed(String),
}

/// Off removes the task and the copy first, which asks for elevation once.
#[tauri::command]
pub async fn set_sync_grant(app: AppHandle, on: bool) -> Result<(), GrantError> {
    let storage = app.state::<Storage>();
    if !on && let Some(grant) = Grant::for_user(&app.config().identifier, Job::Sync) {
        let granted = grant.exe().is_ok_and(|exe| exe.exists());
        let sync = app.state::<AutoSync>();
        // Also while a start waits on its prompt: it could authorize again right after.
        let in_use = match sync.status().phase {
            Phase::Off => false,
            Phase::Starting => true,
            _ => needs_elevation(capture_method(&app), super::backend::npcap_admin_only),
        };
        if granted && in_use {
            return Err(GrantError::SyncOn);
        }
        if granted {
            let owner = sync.owner;
            let revoked =
                tauri::async_runtime::spawn_blocking(move || grant.revoke_elevated(owner))
                    .await
                    .map_err(|err| GrantError::Failed(err.to_string()))?;
            match revoked {
                Ok(()) => tracing::info!("the sync helper's grant was removed"),
                Err(ElevateError::Declined) => return Err(GrantError::Declined),
                Err(ElevateError::Failed(err)) => return Err(GrantError::Failed(err.to_string())),
            }
        }
    }
    storage
        .set_setting(GRANT, &on.to_string())
        .map_err(|err| GrantError::Failed(format!("{err:?}")))
}

#[tauri::command]
pub fn set_capture_method(
    storage: State<'_, Storage>,
    sync: State<'_, AutoSync>,
    method: Method,
) -> Result<(), SnapshotError> {
    let value = serde_json::to_string(&method).expect("a unit variant serializes");
    storage.set_setting(METHOD, &value)?;
    sync.set_method(method);
    Ok(())
}

#[tauri::command]
pub fn set_sync_auto_start(storage: State<'_, Storage>, on: bool) -> Result<(), SnapshotError> {
    storage.set_setting(AUTO_START, &on.to_string())
}

#[tauri::command]
pub fn set_wish_auto_read(
    storage: State<'_, Storage>,
    sync: State<'_, AutoSync>,
    on: bool,
) -> Result<(), SnapshotError> {
    storage.set_setting(WISH_AUTO_READ, &on.to_string())?;
    sync.set_wish_auto_read(on);
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::capture::grant::State;

    #[test]
    fn a_grant_in_use_has_no_failure_unless_the_last_start_failed() {
        let folder = || Some(PathBuf::from("Moongazer"));
        let named = Some(GrantFailure::Folder {
            path: "Moongazer".to_owned(),
        });
        let grant_failure = |state, failed, foreign| grant_failure(state, failed, foreign, true);
        assert_eq!(grant_failure(Some(State::Ready), false, folder()), None);
        // The copy is there, the task is not.
        assert_eq!(
            grant_failure(Some(State::Ready), true, None),
            Some(GrantFailure::Other)
        );
        assert_eq!(grant_failure(Some(State::Ready), true, folder()), named);
        assert_eq!(grant_failure(Some(State::Outdated), false, None), None);
        assert_eq!(grant_failure(Some(State::Outdated), false, folder()), named);
        assert_eq!(grant_failure(Some(State::Missing), true, folder()), named);
        assert_eq!(grant_failure(None, true, None), Some(GrantFailure::Other));
    }

    #[test]
    fn a_grant_others_could_replace_is_not_used_however_it_stands() {
        for state in [State::Missing, State::Outdated, State::Ready] {
            assert_eq!(
                grant_failure(Some(state), false, None, false),
                Some(GrantFailure::Unprotected)
            );
        }
    }

    #[test]
    fn grant_failures_serialize_as_the_page_reads_them() {
        let folder = GrantFailure::Folder {
            path: "Moongazer".to_owned(),
        };
        assert_eq!(
            serde_json::to_value([folder, GrantFailure::Other, GrantFailure::Unprotected]).unwrap(),
            json!([
                { "kind": "folder", "path": "Moongazer" },
                { "kind": "other" },
                { "kind": "unprotected" }
            ])
        );
    }
}
