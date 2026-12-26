// SPDX-License-Identifier: MIT

// The scheduler starts the elevated helper directly from a copy of this
// executable. Suppress console creation there as well as in the CLI launcher.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    use std::path::PathBuf;
    use std::process::ExitCode;

    if let Some(code) = moongazer_headless::run_capture_helper() {
        return ExitCode::from(code as u8);
    }
    if std::env::args_os().len() != 1 {
        return ExitCode::from(2);
    }
    let Some(data) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) else {
        return ExitCode::from(1);
    };
    let Ok(exe) = std::env::current_exe() else {
        return ExitCode::from(1);
    };
    let Some(dir) = exe.parent() else {
        return ExitCode::from(1);
    };
    match moongazer_headless::core::run(&data.join("MoongazerCore"), dir.join("capture-pack")) {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::from(1),
    }
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(2)
}
