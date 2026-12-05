// SPDX-License-Identifier: MIT

//! Persistence and notifications used by Core's capture supervisor and IPC.

use std::collections::{BTreeMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use account::Export;
use account::delta::{self, Change};
use anyhow::Result;
use serde::Serialize;
use serde_json::{Value, json};
use storage::{Check, Db, Outcome, Session, Snapshot};

use crate::api::Reply;
use crate::capture::{self, now_ms};

pub struct Host {
    pub pack: PathBuf,
    db: Mutex<Db>,
    live: Mutex<Option<(i64, String)>>,
    events: Mutex<Events>,
    observations: Mutex<BTreeMap<u64, Observation>>,
}

#[derive(Default)]
struct Events {
    sequence: u64,
    updates: VecDeque<Update>,
}

#[derive(Serialize)]
struct Update {
    id: u64,
    event: &'static str,
    data: Value,
}

pub struct Captured {
    pub saved: bool,
    pub session: Option<i64>,
}

#[derive(Clone, Copy)]
pub struct Observation {
    pub at: i64,
    pub snapshot: i64,
    pub duplicate: bool,
}

impl Host {
    pub fn open(file: &Path, pack: PathBuf) -> Result<Self> {
        Ok(Self {
            pack,
            db: Mutex::new(Db::open(file)?),
            live: Mutex::default(),
            events: Mutex::default(),
            observations: Mutex::default(),
        })
    }

    pub fn db(&self) -> MutexGuard<'_, Db> {
        self.db.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn release_idle_memory(&self) {
        if let Err(error) = self.db().release_memory() {
            tracing::debug!(%error, "could not release SQLite cache");
        }
        crate::win::release_heap_cache();
    }

    pub fn emit(&self, event: &'static str, data: impl Serialize) {
        let Ok(data) = serde_json::to_value(data) else {
            return;
        };
        let mut events = self.events.lock().unwrap_or_else(PoisonError::into_inner);
        events.sequence += 1;
        let id = events.sequence;
        if events.updates.len() == 64 {
            events.updates.pop_front();
        }
        events.updates.push_back(Update { id, event, data });
    }

    pub fn updates(&self, after: u64) -> Value {
        let events = self.events.lock().unwrap_or_else(PoisonError::into_inner);
        let missed = events
            .updates
            .front()
            .is_some_and(|first| after.saturating_add(1) < first.id);
        let updates: Vec<_> = events
            .updates
            .iter()
            .filter(|item| item.id > after)
            .collect();
        json!({ "cursor": events.sequence, "missed": missed || after > events.sequence, "updates": updates })
    }

    pub fn option(&self, key: &str) -> Option<String> {
        self.db().setting(key).ok().flatten()
    }

    pub fn set_option(&self, key: &str, on: bool) {
        if let Err(err) = self.db().set_setting(key, &on.to_string()) {
            tracing::warn!(%err, key, "saving capture setting failed");
        }
    }

    pub fn read_pack(&self) -> Result<capture::pack::Pack> {
        capture::pack(&self.pack)
    }

    pub fn capture(
        &self,
        export: &Export,
        text: &str,
        session: Option<Session>,
    ) -> Result<Captured> {
        let now = now_ms() as i64;
        let at = export.taken_at().unwrap_or(now);
        let outcome = self
            .db()
            .import(export, text.as_bytes(), at, now, Check::Mark, session)?;
        let id = match &outcome {
            Outcome::Saved { snapshot } => snapshot.id,
            Outcome::Duplicate { id, .. } => *id,
            Outcome::NeedsConfirmation { .. } => unreachable!("Check::Mark never asks"),
        };
        let captured = match outcome {
            Outcome::Saved { snapshot } => Captured {
                saved: true,
                session: snapshot.session,
            },
            Outcome::Duplicate { id, .. } => Captured {
                saved: false,
                session: match session {
                    Some(Session::New) => Some(id),
                    Some(Session::Of(login)) => Some(login),
                    None => None,
                },
            },
            Outcome::NeedsConfirmation { .. } => unreachable!("Check::Mark never asks"),
        };
        if session == Some(Session::New)
            && let Some(uid) = export.uid()
        {
            self.observations
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .insert(
                    uid,
                    Observation {
                        at,
                        snapshot: id,
                        duplicate: !captured.saved,
                    },
                );
        }
        Ok(captured)
    }

    pub fn observation(&self, uid: u64) -> Option<Observation> {
        self.observations
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&uid)
            .copied()
    }

    pub fn import(&self, text: &str, modified_at: Option<i64>, confirmed: bool) -> Reply {
        use account::ParseError;
        let export = match account::parse(text.as_bytes()) {
            Ok(export) => export,
            Err(error) => {
                let detail = match error {
                    ParseError::Json(error) => {
                        json!({"kind":"invalid", "message":error.to_string()})
                    }
                    ParseError::NotGood => json!({"kind":"notGood"}),
                    ParseError::UnsupportedVersion(version) => {
                        json!({"kind":"unsupportedVersion", "message": version})
                    }
                    ParseError::NotLeyline => json!({"kind":"notLeyline"}),
                };
                return Reply::new("invalid_export", detail);
            }
        };
        let now = now_ms() as i64;
        let taken_at = export.taken_at().or(modified_at).unwrap_or(now);
        let check = if confirmed {
            Check::Confirmed
        } else {
            Check::Ask
        };
        let outcome = self
            .db()
            .import(&export, text.as_bytes(), taken_at, now, check, None);
        match outcome {
            Ok(outcome) => {
                if matches!(outcome, Outcome::Saved { .. }) {
                    self.emit("snapshots-changed", ());
                }
                Reply::new("ok", json!({ "outcome": outcome, "keys": export.keys() }))
            }
            Err(err) => {
                tracing::warn!(%err, "importing desktop snapshot failed");
                Reply::code("storage_error")
            }
        }
    }

    pub fn kept_exports(&self, uid: u64) -> impl Iterator<Item = Vec<u8>> + '_ {
        let ids = self
            .db()
            .list()
            .unwrap_or_default()
            .into_iter()
            .filter(|row| row.id > 0 && row.has_raw && row.uid == Some(uid))
            .map(|row| row.id)
            .collect::<Vec<_>>();
        ids.into_iter()
            .filter_map(|id| self.db().raw(id).ok().flatten())
    }

    pub fn forget_old_causes(&self) {
        if let Err(err) = self
            .db()
            .forget_causes(now_ms() as i64 - 30 * 24 * 60 * 60 * 1000)
        {
            tracing::warn!(%err, "forgetting old capture causes failed");
        }
    }

    pub fn append_batch(
        &self,
        session: i64,
        at: i64,
        export: &Export,
        changes: &[Change],
        causes: Option<&[u8]>,
    ) -> Result<Option<i64>> {
        let json = serde_json::to_vec(changes)?;
        self.db().append_batch(
            session,
            at,
            &export.summary(),
            &export.content_hash,
            &json,
            causes,
        )
    }

    pub fn set_live(&self, batch: i64, json: String) -> Option<Snapshot> {
        *self.live.lock().unwrap_or_else(PoisonError::into_inner) = Some((batch, json));
        let head = self.db().head(batch).ok()??;
        Some(Snapshot {
            live: true,
            has_raw: true,
            ..head
        })
    }

    pub fn clear_live(&self) -> bool {
        self.live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take()
            .is_some()
    }

    pub fn list(&self) -> Result<Vec<Snapshot>> {
        let mut rows = self.db().list()?;
        if let Some((batch, _)) = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
            && let Some(row) = rows.iter_mut().find(|row| row.id == -*batch)
        {
            row.live = true;
            row.has_raw = true;
        }
        Ok(rows)
    }

    pub fn export(&self, id: i64) -> Result<Option<String>> {
        if id >= 0 {
            return self
                .db()
                .raw(id)?
                .map(String::from_utf8)
                .transpose()
                .map_err(Into::into);
        }
        let Some(batch) = id.checked_neg() else {
            return Ok(None);
        };
        if let Some((live, json)) = self
            .live
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .as_ref()
            && *live == batch
        {
            return Ok(Some(json.clone()));
        }
        let parts = self.db().rebuild_parts(batch)?;
        parts
            .map(|parts| {
                delta::rebuild(
                    &parts.base,
                    parts.batches.iter().map(Vec::as_slice),
                    parts.at,
                    &parts.content_hash,
                )
                .map_err(Into::into)
            })
            .transpose()
    }

    pub fn timeline(&self, session: i64) -> Result<Value> {
        let batches = self.db().timeline(session)?;
        let rows = batches
            .into_iter()
            .map(|batch| {
                let changes: Value = serde_json::from_slice(&batch.changes)?;
                Ok::<_, anyhow::Error>(
                    json!({ "id": batch.id, "at": batch.at, "changes": changes }),
                )
            })
            .collect::<Result<Vec<_>>>()?;
        Ok(Value::Array(rows))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fresh_login_can_complete_a_wait_even_when_its_snapshot_is_a_duplicate() {
        let host = Host {
            pack: PathBuf::new(),
            db: Mutex::new(Db::open_in_memory().unwrap()),
            live: Mutex::default(),
            events: Mutex::default(),
            observations: Mutex::default(),
        };
        let uid = 100_000_001;
        let original = json!({
            "format": "GOOD", "version": 3, "leyline": true, "gi_player": {"uid": uid},
            "materials": {"Mora": 42},
        });
        let text = original.to_string();
        let imported = host.import(&text, Some(1000), true);
        let snapshot = imported.data["outcome"]["snapshot"]["id"].as_i64().unwrap();
        let export = account::parse(text.as_bytes()).unwrap();
        let now = now_ms() as i64;
        host.capture(&export, &text, Some(Session::New)).unwrap();
        let latest = host.observation(uid).unwrap();
        assert!(latest.duplicate);
        assert!(latest.at >= now);
        assert_eq!(snapshot, latest.snapshot);
    }
}
