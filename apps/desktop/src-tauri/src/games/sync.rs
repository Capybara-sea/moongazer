// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Watch approved inventory exports independently of the Genshin sync service.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use account::games::{Game, Profile};
use chrono::NaiveDateTime;
use serde::Serialize;
use sha2::{Digest, Sha256};
use storage::GameSource;
use tauri::{AppHandle, Manager, State};

use super::parse;
use crate::snapshots::{SnapshotError, Storage, now_ms};

pub(super) const GAMES: [(Game, &str); 2] = [
    (Game::Hsr, "StarRail.exe"),
    (Game::Zzz, "ZenlessZoneZero.exe"),
];

#[cfg(windows)]
pub(crate) fn process(game: Game) -> &'static str {
    GAMES
        .into_iter()
        .find(|(key, _)| *key == game)
        .expect("each supported game has a process")
        .1
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    #[default]
    Off,
    Watching,
    Updated,
    Read,
    InvalidFile,
    WrongAccount,
    Storage,
}

#[derive(Clone, Copy, Default, Serialize)]
pub struct Status {
    running: Option<bool>,
    uid: Option<u32>,
    phase: Phase,
    revision: u32,
}

#[derive(Default)]
pub struct Statuses(Mutex<HashMap<Game, Status>>);

#[tauri::command]
pub async fn game_sync_status(
    storage: State<'_, Storage>,
    statuses: State<'_, Statuses>,
    game: Game,
) -> Result<Status, SnapshotError> {
    let uid = storage.with_db(|db| Ok(db.game_source(game)?.map(|s| s.uid)))?;
    let mut status = statuses
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&game)
        .copied()
        .unwrap_or_default();
    if uid != status.uid {
        status.uid = uid;
        status.phase = if uid.is_some() {
            Phase::Watching
        } else {
            Phase::Off
        };
    }
    Ok(status)
}

#[tauri::command]
pub async fn stop_game_sync(storage: State<'_, Storage>, game: Game) -> Result<(), SnapshotError> {
    storage.with_db(|db| db.stop_game_source(game))
}

pub(super) fn archive_name(path: &Path) -> bool {
    path.file_name()
        .and_then(|s| s.to_str())
        .and_then(|s| s.strip_prefix("archive_output-"))
        .and_then(|s| s.strip_suffix(".json"))
        .is_some_and(|s| {
            s.len() == 19 && NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H-%M-%S").is_ok()
        })
}

/// Only the archiver's dated file names form a series. Never follow a new
/// file when there is no embedded UID to match against the chosen account.
fn candidates(game: Game, source: &GameSource) -> Result<Vec<PathBuf>, Phase> {
    let mut files = Vec::new();
    if game == Game::Hsr && !source.anonymous && archive_name(&source.path) {
        let folder = source.path.parent().ok_or(Phase::Read)?;
        for entry in fs::read_dir(folder).map_err(|_| Phase::Read)?.flatten() {
            let candidate = entry.path();
            if candidate > source.path
                && archive_name(&candidate)
                && entry.file_type().is_ok_and(|t| t.is_file())
            {
                files.push(candidate);
            }
        }
    }
    files.sort_unstable_by(|a, b| b.cmp(a));
    files.push(source.path.clone());
    Ok(files)
}

fn inventory(game: Game, text: &str, source: &GameSource) -> Result<Profile, Phase> {
    let mut p = parse(game, text)
        .map_err(|_| Phase::InvalidFile)?
        .into_iter()
        .next()
        .ok_or(Phase::InvalidFile)?;
    if !p.pulls.is_empty() || p.inventory.screen {
        return Err(Phase::InvalidFile);
    }
    if p.uid != source.uid && !(p.uid == 0 && source.anonymous) {
        return Err(Phase::WrongAccount);
    }
    p.uid = source.uid;
    Ok(p)
}

#[derive(PartialEq, Eq)]
struct Stamp {
    path: PathBuf,
    modified: SystemTime,
    len: u64,
}

impl Stamp {
    fn read(path: PathBuf) -> Result<Self, Phase> {
        let meta = fs::metadata(&path).map_err(|_| Phase::Read)?;
        if !meta.is_file() {
            return Err(Phase::Read);
        }
        Ok(Self {
            path,
            modified: meta.modified().map_err(|_| Phase::Read)?,
            len: meta.len(),
        })
    }
}

#[derive(Default)]
struct Monitor {
    source: Option<GameSource>,
    stamps: Vec<Stamp>,
    status: Status,
}

impl Monitor {
    fn scan(&mut self, storage: &Storage, game: Game, running: Option<bool>) {
        if running != self.status.running {
            // Recheck on launch and on exit, including writers that preserve modification times.
            self.stamps.clear();
            self.status.running = running;
            if running == Some(true) && self.status.uid.is_some() {
                self.status.phase = Phase::Watching;
            }
        }
        if let Err(phase) = self.update(storage, game) {
            self.status.phase = phase;
            if matches!(phase, Phase::Read | Phase::Storage) {
                self.stamps.clear();
            }
        }
    }

    fn update(&mut self, storage: &Storage, game: Game) -> Result<(), Phase> {
        let source = storage
            .with_db(|db| db.game_source(game))
            .map_err(|_| Phase::Storage)?;
        if self.source != source {
            self.stamps.clear();
            self.status.uid = source.as_ref().map(|s| s.uid);
            self.status.phase = if source.is_some() {
                Phase::Watching
            } else {
                Phase::Off
            };
            self.source = source;
        }
        let Some(source) = self.source.clone() else {
            return Ok(());
        };
        let Some((profile, next)) = self.read_update(game, &source)? else {
            return Ok(());
        };
        let saved = storage
            .with_db(|db| {
                // The user may have stopped watching, rebound or deleted the account during the read.
                if db.game_source(game)?.as_ref() != Some(&source) {
                    return Ok(false);
                }
                db.save_game_profile(game, profile, now_ms(), Some(&next))?;
                Ok(true)
            })
            .map_err(|_| Phase::Storage)?;
        if saved {
            self.source = Some(next);
            self.status.revision = self.status.revision.wrapping_add(1);
            self.status.phase = Phase::Updated;
        }
        Ok(())
    }

    fn read_update(
        &mut self,
        game: Game,
        source: &GameSource,
    ) -> Result<Option<(Profile, GameSource)>, Phase> {
        // A new export for another account can sort ahead of a matching file
        // that is still being written. Recheck when either file changes.
        let files = candidates(game, source)?;
        if self.stamps.len() == files.len()
            && self.stamps.iter().zip(&files).all(|(stamp, path)| {
                Stamp::read(path.clone()).is_ok_and(|current| current == *stamp)
            })
        {
            return Ok(None);
        }
        self.stamps.clear();
        let mut skipped = None;
        for path in files {
            let stamp = Stamp::read(path.clone()).map_err(|reason| skipped.unwrap_or(reason))?;
            let text = fs::read_to_string(&path).map_err(|_| Phase::Read)?;
            if stamp != Stamp::read(path.clone())? {
                self.stamps.clear();
                return Ok(None);
            }
            self.stamps.push(stamp);
            let digest: [u8; 32] = Sha256::digest(text.as_bytes()).into();
            if source.digest == digest {
                if let Some(reason) = skipped {
                    return Err(reason);
                }
                if self.status.phase != Phase::Updated {
                    self.status.phase = Phase::Watching;
                }
                return Ok(None);
            }
            match inventory(game, &text, source) {
                Ok(profile) => {
                    return Ok(Some((
                        profile,
                        GameSource {
                            path,
                            digest,
                            ..source.clone()
                        },
                    )));
                }
                Err(reason) => {
                    // If several exports arrived while closed, a more recent file
                    // for another UID must not hide the most recent matching one.
                    skipped.get_or_insert(reason);
                }
            }
        }
        Err(skipped.unwrap_or(Phase::Read))
    }
}

#[derive(Default)]
struct Worker {
    monitors: [Monitor; 2],
    processes: Vec<u64>,
}

impl Worker {
    fn tick(&mut self, app: &AppHandle) {
        let storage = app.state::<Storage>();
        let statuses = app.state::<Statuses>();
        #[cfg(windows)]
        let processes =
            crate::win::capture::find_processes(&GAMES.map(|(_, name)| name), &mut self.processes);
        for ((game, name), monitor) in GAMES.into_iter().zip(&mut self.monitors) {
            #[cfg(windows)]
            let running = processes
                .as_ref()
                .map(|ps| ps.iter().any(|p| p.name == name));
            #[cfg(target_os = "linux")]
            let running = Some(crate::win::find_process(&[name], &mut self.processes).is_some());
            monitor.scan(&storage, game, running);
            statuses
                .0
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(game, monitor.status);
        }
    }
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut worker = Worker::default();
        loop {
            let handle = app.clone();
            let result = tauri::async_runtime::spawn_blocking(move || {
                worker.tick(&handle);
                worker
            })
            .await;
            let Ok(next) = result else {
                tracing::error!("inventory monitor stopped");
                break;
            };
            worker = next;
            tokio::time::sleep(Duration::from_secs(3)).await;
        }
    });
}

#[cfg(test)]
mod tests;
