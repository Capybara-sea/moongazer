// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The desktop controls the same per-user Core as the CLI.

use std::io;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use moongazer_headless::api::{Command, Reply};
use moongazer_headless::{CapturePhase, client, pipe};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::snapshots::{self, SnapshotError, Storage};

const KEEP_RUNNING: &str = "core.keepRunning";
pub const SYNC_AUTO_START: &str = "sync.autoStart";
pub const WISH_AUTO_READ: &str = "wishes.autoRead";
pub const SYNC_GRANT: &str = "sync.grant";

#[derive(Default)]
pub struct Runtime {
    lifecycle: Mutex<Lifecycle>,
}

#[derive(Default)]
struct Lifecycle {
    closing: bool,
    restarting: bool,
    start_error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoreStatus {
    state: &'static str,
    error: Option<String>,
}

impl CoreStatus {
    fn from_reply(reply: Reply) -> Self {
        let (state, error) = match (reply.status.as_str(), reply.data["state"].as_str()) {
            ("ok", Some("ready")) if reply.data["desktop"] == true => ("ready", None),
            ("ok", Some("ready")) => ("unavailable", Some("core_update_required".into())),
            ("ok", Some("stopping")) | ("core_stopping", _) => ("stopping", None),
            ("core_offline", _) => ("offline", None),
            ("core_not_installed" | "core_start_failed", _) => ("offline", Some(reply.status)),
            _ => ("unavailable", Some(reply.status)),
        };
        Self { state, error }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoreSettings {
    keep_running: bool,
    status: CoreStatus,
}

fn contact(call: impl FnOnce(&str) -> Reply) -> Reply {
    match pipe::name() {
        Ok(name) => call(&name),
        Err(_) => Reply::code("identity_unavailable"),
    }
}

fn send(command: Command) -> Reply {
    contact(|name| client::send(name, command))
}

pub async fn request(command: Command) -> Result<Value, SnapshotError> {
    let reply = tauri::async_runtime::spawn_blocking(move || send(command))
        .await
        .map_err(|err| SnapshotError::Storage(err.to_string()))?;
    if reply.status == "ok" {
        return Ok(reply.data);
    }
    if reply.status == "invalid_request" {
        return Err(SnapshotError::Storage("core_update_required".into()));
    }
    if reply.status == "invalid_export" {
        return Err(serde_json::from_value(reply.data)
            .unwrap_or_else(|_| SnapshotError::Storage("invalid_export".into())));
    }
    Err(SnapshotError::Storage(reply.status))
}

pub fn offline(error: &SnapshotError) -> bool {
    matches!(error, SnapshotError::Storage(code) if matches!(code.as_str(),
        "core_offline" | "core_unreachable" | "core_stopping" | "core_update_required"))
}

fn keep_running(value: Option<&str>) -> bool {
    value != Some("false")
}

impl Runtime {
    fn start(&self, app: &AppHandle) -> CoreStatus {
        let mut lifecycle = self
            .lifecycle
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if lifecycle.closing {
            return CoreStatus::from_reply(Reply::code("core_stopping"));
        }
        let status = CoreStatus::from_reply(contact(|name| client::start(name, || locate(app))));
        lifecycle.start_error.clone_from(&status.error);
        status
    }

    fn status(&self) -> CoreStatus {
        let lifecycle = self
            .lifecycle
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let mut status =
            CoreStatus::from_reply(contact(|name| client::send(name, Command::Status)));
        if status.state == "offline" {
            status.error.clone_from(&lifecycle.start_error);
        }
        status
    }

    pub fn preserve_for_restart(&self) {
        let mut lifecycle = self
            .lifecycle
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        lifecycle.restarting = true;
    }

    pub fn shutdown(&self, storage: &Storage) {
        let mut lifecycle = self
            .lifecycle
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        lifecycle.closing = true;
        if lifecycle.restarting || keep_running(storage.setting(KEEP_RUNNING).as_deref()) {
            return;
        }
        let reply = contact(client::stop);
        if reply.status != "ok" {
            tracing::warn!(
                status = reply.status,
                "Core shutdown could not be confirmed"
            );
        }
    }
}

pub fn start_in_background(app: &AppHandle) {
    let app = app.clone();
    let spawned = thread::Builder::new()
        .name("moongazer-core-client".into())
        .spawn(move || {
            let status = app.state::<Runtime>().start(&app);
            if let Some(error) = status.error {
                tracing::warn!(%error, "Core startup failed");
            }
            follow(&app);
        });
    if let Err(err) = spawned {
        tracing::warn!(%err, "could not start Core client");
    }
}

fn start_command(storage: &Storage, authorize: bool) -> Command {
    Command::DesktopCaptureStart {
        authorize,
        remember: storage.setting(SYNC_GRANT).as_deref() != Some("false"),
        wish_auto_read: storage.setting(WISH_AUTO_READ).as_deref() == Some("true"),
    }
}

fn follow(app: &AppHandle) {
    let runtime = app.state::<Runtime>();
    let mut cursor = 0;
    let mut pid = None;
    let mut connected = false;
    #[cfg(windows)]
    let mut processes = Vec::new();
    #[cfg(windows)]
    let mut observe_at = std::time::Instant::now();
    let mut auto_start = app.state::<Storage>().setting(SYNC_AUTO_START).as_deref() == Some("true");
    #[cfg(windows)]
    {
        auto_start |= crate::elevation::take_resume_sync(app) == Some(true);
    }
    loop {
        if runtime
            .lifecycle
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .closing
        {
            break;
        }
        #[cfg(windows)]
        if std::time::Instant::now() >= observe_at {
            let games = crate::win::capture::find_processes(
                &moongazer_headless::GAME_PROCESSES,
                &mut processes,
            );
            crate::launcher::observe(app, games.as_deref());
            observe_at = std::time::Instant::now() + Duration::from_secs(1);
        }
        let reply = send(Command::DesktopPoll { after: cursor });
        if reply.status != "ok" {
            if connected {
                let _ = app.emit(
                    "capture-status",
                    json!({
                        "phase": "off", "helper": "off", "server": null, "entered": false,
                        "account": null, "loginAt": null, "lostAt": null, "settled": false,
                        "savedAt": null, "compatible": false, "problem": { "kind": "helperExited" }
                    }),
                );
                crate::background::sync_status(app, CapturePhase::Off);
            }
            connected = false;
            thread::sleep(Duration::from_millis(1000));
            continue;
        }

        let current_pid = reply.data["pid"].as_u64();
        cursor = reply.data["cursor"].as_u64().unwrap_or(0);
        if !connected || pid != current_pid || reply.data["missed"] == true {
            pid = current_pid;
            connected = true;
            let _ = app.emit("snapshots-changed", ());
            let _ = app.emit("capture-changes-cleared", ());
            let status = send(Command::DesktopCaptureStatus);
            if status.status == "ok" {
                forward(app, "capture-status", status.data);
            }
            let mut batches = send(Command::DesktopCaptureChanges);
            if let Some(batches) = batches.data.as_array_mut() {
                for batch in batches {
                    forward(app, "capture-change", batch.take());
                }
            }
        } else if let Some(updates) = reply.data["updates"].as_array() {
            for update in updates {
                if let Some(event) = update.get("event").and_then(Value::as_str) {
                    forward(app, event, update["data"].clone());
                }
            }
        }

        if auto_start {
            // A CLI capture takes precedence. Try the saved auto-start setting
            // after that session ends, without prompting for elevation.
            let started = send(start_command(&app.state::<Storage>(), false));
            auto_start = started.status == "sync_busy";
        }
        #[cfg(windows)]
        if crate::ingame::active(app) {
            thread::sleep(Duration::from_millis(40));
            continue;
        }
        thread::sleep(Duration::from_millis(600));
    }
}

fn forward(app: &AppHandle, event: &str, mut data: Value) {
    match event {
        "capture-status" => {
            if let Ok(phase) = serde_json::from_value(data["phase"].clone()) {
                crate::background::sync_status(app, phase);
            }
        }
        "snapshot-head" => snapshots::mark_core_snapshot(&mut data),
        "capture-change"
        | "capture-changes-cleared"
        | "snapshots-changed"
        | "wishes-progress"
        | "wishes-read"
        | "wishes-live"
        | "capture-game" => {}
        _ => return,
    }
    let _ = app.emit(event, data);
}

#[tauri::command]
pub async fn capture_status() -> Result<Value, SnapshotError> {
    request(Command::DesktopCaptureStatus).await
}

#[tauri::command]
pub async fn capture_changes() -> Result<Value, SnapshotError> {
    request(Command::DesktopCaptureChanges).await
}

#[tauri::command]
pub async fn capture_start(app: AppHandle) -> Result<(), SnapshotError> {
    request(start_command(&app.state::<Storage>(), true))
        .await
        .map(|_| ())
}

#[tauri::command]
pub async fn capture_stop() -> Result<(), SnapshotError> {
    request(Command::DesktopCaptureStop).await?;
    // The existing restart action sends stop then start. Wait for the Core
    // supervisor to finish before acknowledging stop to that caller.
    for _ in 0..100 {
        let status = request(Command::DesktopCaptureStatus).await?;
        if status["phase"] == "off" {
            return Ok(());
        }
        tauri::async_runtime::spawn_blocking(|| thread::sleep(Duration::from_millis(250)))
            .await
            .map_err(|err| SnapshotError::Storage(err.to_string()))?;
    }
    Err(SnapshotError::Storage("stop_timeout".into()))
}

#[tauri::command]
pub async fn capture_save_now() -> Result<(), SnapshotError> {
    request(Command::DesktopCaptureSave).await.map(|_| ())
}

#[tauri::command]
pub async fn core_settings(app: AppHandle) -> Result<CoreSettings, SnapshotError> {
    let keep_running = keep_running(
        app.state::<Storage>()
            .read_setting(KEEP_RUNNING)?
            .as_deref(),
    );
    let status = tauri::async_runtime::spawn_blocking(move || app.state::<Runtime>().status())
        .await
        .unwrap_or_else(|_| CoreStatus::from_reply(Reply::code("core_unreachable")));
    Ok(CoreSettings {
        keep_running,
        status,
    })
}

#[tauri::command]
pub fn set_core_keep_running(storage: State<'_, Storage>, on: bool) -> Result<(), SnapshotError> {
    storage.set_setting(KEEP_RUNNING, &on.to_string())
}

#[tauri::command]
pub async fn start_core(app: AppHandle) -> CoreStatus {
    tauri::async_runtime::spawn_blocking(move || app.state::<Runtime>().start(&app))
        .await
        .unwrap_or_else(|_| CoreStatus::from_reply(Reply::code("core_start_failed")))
}

fn locate(app: &AppHandle) -> io::Result<Option<PathBuf>> {
    let exe = std::env::current_exe()?;
    if let Some(target) = exe.parent().and_then(std::path::Path::parent)
        && target.file_name().is_some_and(|name| name == "target")
    {
        let dev_core = target.join("headless").join(client::EXECUTABLE);
        if dev_core.is_file() {
            return Ok(Some(dev_core));
        }
    }
    let adjacent = exe.with_file_name(client::EXECUTABLE);
    if adjacent.is_file() {
        return Ok(Some(adjacent));
    }
    bundled(app)
}

#[cfg(not(bundled_core))]
fn bundled(_: &AppHandle) -> io::Result<Option<PathBuf>> {
    Ok(None)
}

#[cfg(bundled_core)]
fn bundled(app: &AppHandle) -> io::Result<Option<PathBuf>> {
    use std::fs;
    use std::path::Path;

    fn install(path: &Path, contents: &[u8]) -> io::Result<()> {
        if fs::read(path).is_ok_and(|current| current == contents) {
            return Ok(());
        }
        let staged = path.with_extension(format!("{}.new", std::process::id()));
        fs::write(&staged, contents)?;
        let result = fs::rename(&staged, path);
        if result.is_err() {
            let _ = fs::remove_file(&staged);
        }
        result
    }

    macro_rules! pack_files {
        ($($name:literal),+ $(,)?) => {
            [$(($name, &include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/capture-pack/", $name))[..])),+]
        };
    }
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(io::Error::other)?
        .join("core")
        .join(app.package_info().version.to_string());
    let pack = dir.join("capture-pack");
    fs::create_dir_all(&pack)?;
    for (name, contents) in pack_files!(
        "pack.json",
        "gi.json",
        "game_data.gz",
        "commission-cities.json",
        "commission-rewards.json",
        "item-names.json",
    ) {
        install(&pack.join(name), contents)?;
    }
    let exe = dir.join(client::EXECUTABLE);
    install(&exe, include_bytes!(env!("MOONGAZER_BUNDLED_CORE")))?;
    Ok(Some(exe))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_core_running_for_existing_settings_and_respects_opt_out() {
        assert!(keep_running(None));
        assert!(keep_running(Some("true")));
        assert!(!keep_running(Some("false")));
    }
}
