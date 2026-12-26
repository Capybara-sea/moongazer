// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! One standalone scanner run, with its own output directory.

use std::fs;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use account::games::Game;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tempfile::TempDir;

use super::{ImportError, Picked, Selections, make_preview};

const PROGRAM: &str = "ZZZ-Scanner.Next.exe";
const OPTIONS: [&str; 6] = [
    "--scan-once",
    "--rarities",
    "S",
    "--include-non15",
    "--max-items",
    "0",
];

pub(super) struct Scan {
    child: Child,
    output: TempDir,
}

impl Drop for Scan {
    fn drop(&mut self) {
        if !matches!(self.child.try_wait(), Ok(Some(_))) && self.child.kill().is_ok() {
            let _ = self.child.wait();
        }
    }
}

#[tauri::command]
pub async fn open_disc_scanner(
    app: AppHandle,
    selections: State<'_, Selections>,
) -> Result<bool, ImportError> {
    if !crate::win::grant::unelevated() {
        return Err(ImportError::ScannerStart);
    }
    let mut dialog = app.dialog().file().add_filter(PROGRAM, &["exe"]);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    let Some(file) = dialog.blocking_pick_file() else {
        return Ok(false);
    };
    let path = file.into_path().map_err(|_| ImportError::ScannerPackage)?;
    if !path
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case(PROGRAM))
    {
        return Err(ImportError::ScannerPackage);
    }
    let dir = path.parent().ok_or(ImportError::ScannerPackage)?;
    let mut running = selections.scan.lock().unwrap_or_else(|e| e.into_inner());
    if running.is_some() {
        return Err(ImportError::ScannerStart);
    }
    let output = tempfile::tempdir().map_err(|_| ImportError::ScannerStart)?;
    let child = Command::new(&path)
        .current_dir(dir)
        .args(OPTIONS)
        .arg("--output-root")
        .arg(output.path())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| ImportError::ScannerStart)?;
    *running = Some(Scan { child, output });
    Ok(true)
}

#[tauri::command]
pub fn cancel_disc_scan(selections: State<'_, Selections>) {
    selections
        .scan
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take();
}

fn completed_file(output: &TempDir) -> Result<PathBuf, ImportError> {
    // Only this invocation can contribute a session. Never reuse an old export.
    let mut dirs = fs::read_dir(output.path())
        .map_err(|_| ImportError::NoScan)?
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()));
    let session = dirs.next().ok_or(ImportError::NoScan)?.path();
    let file = session.join("export.json");
    if dirs.next().is_some() || !file.is_file() {
        return Err(ImportError::IncompleteScan);
    }
    // A level-limited run leaves a marker for the first skipped disc.
    for entry in fs::read_dir(&session).map_err(|_| ImportError::Read)? {
        let name = entry.map_err(|_| ImportError::Read)?.file_name();
        if name == "export.partial.json" || name.to_string_lossy().ends_with(".non15.txt") {
            return Err(ImportError::IncompleteScan);
        }
    }
    Ok(file)
}

#[tauri::command]
pub async fn latest_disc_scan(
    selections: State<'_, Selections>,
) -> Result<Option<Picked>, ImportError> {
    loop {
        {
            let mut running = selections.scan.lock().unwrap_or_else(|e| e.into_inner());
            let Some(scan) = running.as_mut() else {
                return Ok(None);
            };
            let status = scan.child.try_wait();
            if !matches!(status, Ok(None)) {
                let scan = running.take().ok_or(ImportError::NoScan)?;
                drop(running);
                if !matches!(status, Ok(Some(code)) if code.success()) {
                    return Err(ImportError::IncompleteScan);
                }
                let file = completed_file(&scan.output)?;
                let text = fs::read_to_string(file).map_err(|_| ImportError::Read)?;
                return make_preview(&selections, Game::Zzz, None, text).map(Some);
            }
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_all_s_rank_levels_and_rejects_incomplete_output() {
        assert!(OPTIONS.contains(&"--include-non15"));
        assert!(OPTIONS.windows(2).any(|w| w == ["--rarities", "S"]));
        assert!(OPTIONS.windows(2).any(|w| w == ["--max-items", "0"]));
        let root = tempfile::tempdir().expect("temporary folder");
        assert!(matches!(completed_file(&root), Err(ImportError::NoScan)));
        let session = root.path().join("run");
        fs::create_dir(&session).expect("session");
        fs::write(session.join("export.json"), "[]").expect("finished run");
        assert!(completed_file(&root).is_ok());
        let stop = session.join("0002.non15.txt");
        fs::write(&stop, "").expect("early stop");
        assert!(matches!(
            completed_file(&root),
            Err(ImportError::IncompleteScan)
        ));
        fs::remove_file(stop).expect("remove marker");
        fs::write(session.join("export.partial.json"), "[]").expect("incomplete run");
        assert!(matches!(
            completed_file(&root),
            Err(ImportError::IncompleteScan)
        ));
    }
}
