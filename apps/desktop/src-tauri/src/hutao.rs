// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! Snap Hutao's settings import. A confirmation refers to the selection
//! from a single prepared preview, with the source already closed.

pub(crate) mod cloud;
mod payload;
pub(crate) mod planning;
mod read;
mod source;
#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use storage::{HutaoArchive, HutaoImport, HutaoPlanConflict, Wish};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::snapshots::{SnapshotError, Storage};
use crate::wishes::now_ms;

const FOLDERS: [&str; 2] = ["Hutao", "HutaoAlpha"];

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ImportError {
    MissingDatabase,
    ReadSource,
    CopyFailed,
    InvalidDatabase,
    UnsupportedDatabase,
    SourceChanged,
    PreviewExpired,
    InvalidSelection,
    ProjectUidRequired,
    ProjectGoalConflict,
    Storage,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum Kind {
    Wishes,
    Cultivation,
    Abyss,
    Theater,
    Stygian,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Self::Wishes => "wishes",
            Self::Cultivation => "cultivation",
            Self::Abyss => "abyss",
            Self::Theater => "theater",
            Self::Stygian => "stygian",
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    path: String,
    name: String,
    has_database: bool,
}

#[tauri::command]
pub fn scan_hutao(app: AppHandle) -> Vec<Folder> {
    app.path()
        .document_dir()
        .map_or_else(|_| Vec::new(), |dir| discover(&dir))
}

fn discover(documents: &Path) -> Vec<Folder> {
    FOLDERS
        .into_iter()
        .filter_map(|name| {
            let dir = documents.join(name);
            dir.is_dir().then(|| Folder {
                path: dir.display().to_string(),
                name: name.to_owned(),
                has_database: source::has_database(&dir),
            })
        })
        .collect()
}

#[tauri::command]
pub async fn pick_hutao_folder(app: AppHandle) -> Result<Option<String>, ImportError> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title(crate::text::text().pick_hutao_dir);
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&window);
    }
    if let Ok(documents) = app.path().document_dir() {
        dialog = dialog.set_directory(documents);
    }
    let Some(picked) = dialog.blocking_pick_folder() else {
        return Ok(None);
    };
    Ok(Some(
        picked
            .into_path()
            .map_err(|_| ImportError::ReadSource)?
            .display()
            .to_string(),
    ))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemMeta {
    name: String,
    item_type: String,
    rank: u8,
}

impl ItemMeta {
    fn fields(item: Option<&Self>) -> (String, String, u8) {
        item.map_or_else(
            || (String::new(), String::new(), 0),
            |item| (item.name.clone(), item.item_type.clone(), item.rank),
        )
    }
}

#[derive(Default)]
pub struct ImportState(Mutex<Session>);

#[derive(Default)]
struct Session {
    generation: u32,
    prepared: Option<Prepared>,
}

#[derive(Default)]
struct Prepared {
    source: String,
    datasets: Vec<Dataset>,
    diagnostics: Vec<Diagnostic>,
}

impl Prepared {
    fn prepare_projects(&mut self, planner: &planning::Catalog) {
        for dataset in &mut self.datasets {
            if matches!(dataset.summary.kind, Kind::Cultivation)
                && let Data::History(project) = &mut dataset.data
            {
                let goals = planner.goals(&project.source_key, &project.entries);
                dataset.summary.skipped += dataset.summary.records - goals.len();
                dataset.summary.records = goals.len();
                dataset.data = Data::Project(std::mem::take(project), goals);
            }
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Diagnostic {
    kind: Kind,
    unavailable: bool,
    skipped: usize,
}

enum Data {
    Wishes(Vec<Wish>),
    History(HutaoArchive),
    Project(HutaoArchive, Vec<Value>),
}

struct Dataset {
    summary: DatasetSummary,
    data: Data,
}

impl Dataset {
    fn selected_uid(&self, project_uid: Option<u64>) -> Result<u64, ImportError> {
        if self.summary.records == 0 {
            return Err(ImportError::InvalidSelection);
        }
        if matches!(self.summary.kind, Kind::Cultivation) {
            return project_uid
                .filter(|uid| valid_uid(*uid))
                .ok_or(ImportError::ProjectUidRequired);
        }
        if project_uid.is_some() {
            return Err(ImportError::InvalidSelection);
        }
        self.summary.uid.ok_or(ImportError::InvalidSelection)
    }
}

fn valid_uid(uid: u64) -> bool {
    (100_000_000..=9_999_999_999).contains(&uid)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DatasetSummary {
    id: usize,
    kind: Kind,
    name: Option<String>,
    uid: Option<u64>,
    records: usize,
    skipped: usize,
    unknown_items: usize,
    first_at: Option<i64>,
    last_at: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    session: u32,
    source: String,
    datasets: Vec<DatasetSummary>,
    diagnostics: Vec<Diagnostic>,
}

#[tauri::command]
pub async fn preview_hutao(
    state: State<'_, ImportState>,
    storage: State<'_, Storage>,
    directory: PathBuf,
    items: HashMap<u32, ItemMeta>,
    planner: planning::Catalog,
) -> Result<Preview, ImportError> {
    let generation = {
        let mut session = state.0.lock().map_err(|_| ImportError::PreviewExpired)?;
        session.generation = session.generation.wrapping_add(1);
        session.prepared = None;
        session.generation
    };
    let mut prepared = tauri::async_runtime::spawn_blocking(move || {
        let mut prepared =
            source::with_copy(&directory, |connection| read::read(connection, &items))?;
        prepared.prepare_projects(&planner);
        prepared.source = directory.display().to_string();
        Ok(prepared)
    })
    .await
    .map_err(|_| ImportError::ReadSource)??;
    if prepared
        .datasets
        .iter()
        .any(|dataset| matches!(dataset.summary.kind, Kind::Cultivation))
    {
        let bindings = storage
            .with_db(|db| db.hutao_project_uids())
            .map_err(|_| ImportError::Storage)?;
        for dataset in &mut prepared.datasets {
            if matches!(dataset.summary.kind, Kind::Cultivation)
                && let Data::Project(project, _) = &dataset.data
            {
                dataset.summary.uid = bindings.get(&project.source_key).copied();
            }
        }
    }
    let mut session = state.0.lock().map_err(|_| ImportError::PreviewExpired)?;
    if session.generation != generation {
        return Err(ImportError::PreviewExpired);
    }
    let preview = Preview {
        session: generation,
        source: prepared.source.clone(),
        datasets: prepared
            .datasets
            .iter()
            .map(|dataset| dataset.summary.clone())
            .collect(),
        diagnostics: prepared.diagnostics.clone(),
    };
    session.prepared = Some(prepared);
    Ok(preview)
}

#[tauri::command]
pub fn cancel_hutao_preview(state: State<'_, ImportState>, session: u32) {
    if let Ok(mut current) = state.0.lock()
        && current.generation == session
    {
        current.generation = current.generation.wrapping_add(1);
        current.prepared = None;
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    id: usize,
    uid: u64,
    added: usize,
    known: usize,
    skipped: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    id: usize,
    project_uid: Option<u64>,
}

#[tauri::command]
pub async fn import_hutao(
    state: State<'_, ImportState>,
    storage: State<'_, Storage>,
    session: u32,
    selections: Vec<Selection>,
) -> Result<Vec<Imported>, ImportError> {
    let mut current = state.0.lock().map_err(|_| ImportError::PreviewExpired)?;
    let prepared = current
        .prepared
        .as_ref()
        .filter(|_| current.generation == session)
        .ok_or(ImportError::PreviewExpired)?;
    let total = selections.len();
    let selected: HashMap<usize, Option<u64>> = selections
        .into_iter()
        .map(|item| (item.id, item.project_uid))
        .collect();
    if selected.is_empty()
        || selected.len() != total
        || selected.keys().any(|id| *id >= prepared.datasets.len())
    {
        return Err(ImportError::InvalidSelection);
    }
    let mut wishes = Vec::new();
    let mut archives = Vec::new();
    let mut summaries = Vec::new();
    for dataset in &prepared.datasets {
        let Some(&project_uid) = selected.get(&dataset.summary.id) else {
            continue;
        };
        let uid = dataset.selected_uid(project_uid)?;
        match &dataset.data {
            Data::Wishes(rows) => wishes.push((uid, rows.as_slice())),
            Data::History(archive) => archives.push(HutaoImport {
                uid,
                archive,
                goals: None,
            }),
            Data::Project(archive, goals) => archives.push(HutaoImport {
                uid,
                archive,
                goals: Some(goals),
            }),
        }
        summaries.push((uid, &dataset.summary));
    }
    let (wish_counts, archive_counts) = storage
        .with_db(
            |db| match db.import_hutao(&prepared.source, now_ms(), &wishes, &archives) {
                Ok(counts) => Ok(Ok(counts)),
                Err(error) if error.is::<HutaoPlanConflict>() => {
                    Ok(Err(ImportError::ProjectGoalConflict))
                }
                Err(error) => Err(error),
            },
        )
        .map_err(|_| ImportError::Storage)??;
    let mut wish_counts = wish_counts.into_iter();
    let mut archive_counts = archive_counts.into_iter();
    let results = summaries
        .into_iter()
        .map(|(uid, summary)| {
            let added = match summary.kind {
                Kind::Wishes => wish_counts.next().unwrap_or(0),
                _ => archive_counts.next().unwrap_or(0),
            };
            Imported {
                id: summary.id,
                uid,
                added,
                known: summary.records - added,
                skipped: summary.skipped,
            }
        })
        .collect();
    current.prepared = None;
    Ok(results)
}

#[tauri::command]
pub async fn challenge_history_uids(
    storage: State<'_, Storage>,
) -> Result<Vec<u64>, SnapshotError> {
    storage.with_db(|db| db.challenge_history_uids())
}

#[tauri::command]
pub async fn challenge_history(
    storage: State<'_, Storage>,
    uid: u64,
    kind: String,
) -> Result<Vec<Value>, SnapshotError> {
    storage.with_db(|db| db.challenge_history(uid, &kind))
}
