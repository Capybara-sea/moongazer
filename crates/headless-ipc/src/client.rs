// SPDX-License-Identifier: MIT

//! The Windows Core's process lifecycle, shared by the desktop and CLI.

use std::fs::File;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command as Process, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde_json::json;

use crate::{
    api::{Command, Reply},
    pipe,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
pub const EXECUTABLE: &str = "moongazer-core.exe";

fn connect(name: &str) -> io::Result<File> {
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match pipe::connect(name) {
            Err(error) if error.raw_os_error() == Some(231) && Instant::now() < deadline => {
                thread::sleep(Duration::from_millis(30));
            }
            other => return other,
        }
    }
}

pub fn send(name: &str, command: Command) -> Reply {
    match connect(name).and_then(|file| pipe::request(&file, command)) {
        Ok(reply) => reply,
        Err(error) if error.kind() == io::ErrorKind::NotFound => Reply::code("core_offline"),
        Err(_) => Reply::code("core_unreachable"),
    }
}

/// Resolves or prepares the executable only when the current user has no listener.
pub fn start(name: &str, executable: impl FnOnce() -> io::Result<Option<PathBuf>>) -> Reply {
    let status = send(name, Command::Status);
    if status.status == "ok" && status.data["state"] == "stopping" {
        return Reply::code("core_stopping");
    }
    if status.status != "core_offline" {
        return status;
    }
    let core = match executable() {
        Ok(Some(core)) if core.is_file() => core,
        Ok(_) => return Reply::code("core_not_installed"),
        Err(_) => return Reply::code("core_start_failed"),
    };
    if pipe::keep_cli_stdio_local().is_err() {
        return Reply::code("core_start_failed");
    }
    if Process::new(core)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_err()
    {
        return Reply::code("core_start_failed");
    }
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let response = send(name, Command::Status);
        if response.status == "ok" && response.data["state"] == "ready" {
            return response;
        }
        if Instant::now() >= deadline {
            return Reply::code("core_start_failed");
        }
        thread::sleep(Duration::from_millis(100));
    }
}

pub fn stop(name: &str) -> Reply {
    let file = match connect(name) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            return Reply::new("ok", json!({"state": "stopped"}));
        }
        Err(_) => return Reply::code("core_unreachable"),
    };
    let Ok(process) = pipe::server_process(&file) else {
        return Reply::code("core_unreachable");
    };
    let Ok(reply) = pipe::request(&file, Command::Stop) else {
        return Reply::code("core_unreachable");
    };
    drop(file);
    if reply.status != "ok" {
        return reply;
    }
    match pipe::exit_code(&process, 30_000) {
        Some(0) => Reply::new("ok", json!({"state": "stopped"})),
        Some(_) => Reply::code("cleanup_unconfirmed"),
        None => Reply::code("stop_timeout"),
    }
}
