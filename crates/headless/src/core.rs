// SPDX-License-Identifier: MIT

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, TryRecvError};
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use serde_json::{Value, json};
use storage::Db;

use crate::capture::service::{AutoSync, Helper, Phase, StartOptions};
use crate::desktop::Host;

use crate::api::{Command, Reply, Request, VERSION, valid_uid};
use crate::capture::{self, Update, now_ms};
use crate::{pipe, snapshots};

/// Keep pages available for queries issued together, then release the cache.
const QUERY_IDLE: Duration = Duration::from_secs(5);

struct Sync {
    id: String,
    uid: u64,
    started: u64,
    state: &'static str,
    result: Value,
    worker: Option<Receiver<Update>>,
    watching_until: Option<u64>,
    cancel: Arc<AtomicBool>,
}

impl Sync {
    fn view(&self) -> Value {
        json!({"session":self.id,"uid":self.uid.to_string(),"state":self.state,
            "started_at":self.started,"snapshot":self.result})
    }

    fn stop(&mut self) {
        if self.watching_until.take().is_some() {
            self.state = "cancelled";
        }
        if self.worker.is_some() {
            self.cancel.store(true, Ordering::Relaxed);
            self.state = "stopping";
        }
    }

    fn poll(&mut self, host: &Host, live: &AutoSync) {
        if let Some(deadline) = self.watching_until {
            if let Some(observed) = host
                .observation(self.uid)
                .filter(|entry| entry.at >= self.started as i64)
            {
                self.state = "saved";
                self.result = json!({
                    "uid":self.uid.to_string(), "observed_at":observed.at,
                    "snapshot_id":observed.snapshot, "duplicate":observed.duplicate,
                });
                self.watching_until = None;
            } else if !live.active() || now_ms() >= deadline {
                self.state = if live.active() {
                    "sync_timeout"
                } else {
                    "capture_failed"
                };
                self.watching_until = None;
            } else if live.status().helper == Helper::Running {
                self.state = "waiting_for_login";
            }
            return;
        }
        let Some(worker) = &self.worker else {
            return;
        };
        loop {
            let outcome = match worker.try_recv() {
                Ok(Update::Ready) => {
                    if !self.cancel.load(Ordering::Relaxed) {
                        self.state = "waiting_for_login";
                    }
                    continue;
                }
                Ok(Update::Finished(result)) => result,
                Err(TryRecvError::Empty) => return,
                Err(TryRecvError::Disconnected) => Err("capture_failed"),
            };
            self.worker = None;
            match outcome.and_then(|export| {
                if self.cancel.load(Ordering::Relaxed) {
                    return Err("cancelled");
                }
                snapshots::save(
                    &mut host.db(),
                    self.uid,
                    &export.json,
                    Some((self.started, export.partial)),
                )
            }) {
                Ok(result) => {
                    crate::daily::prime_saved(host, self.uid, &result);
                    self.state = "saved";
                    self.result = result;
                    host.emit("snapshots-changed", ());
                }
                Err(error) => {
                    self.state = error;
                }
            }
            return;
        }
    }
}

struct Core {
    host: Arc<Host>,
    live: AutoSync,
    session: Option<Sync>,
    sequence: u64,
    stopping: bool,
    release_at: Option<Instant>,
}

impl Core {
    fn active(&self) -> bool {
        self.session
            .as_ref()
            .is_some_and(|session| session.worker.is_some() || session.watching_until.is_some())
    }

    fn release_memory_when_idle(&mut self) {
        let now = Instant::now();
        if self.release_at.is_none_or(|at| at > now) {
            return;
        }
        let waiting = !self.live.active() || self.live.status().phase == Phase::WaitingGame;
        if !self.active() && waiting {
            self.host.release_idle_memory();
            self.release_at = None;
        } else {
            self.release_at = Some(now + QUERY_IDLE);
        }
    }

    fn start_sync(&mut self, uid: u64, timeout: u32, authorize: bool, compatible: bool) -> Reply {
        if !valid_uid(uid) || !(10..=900).contains(&timeout) {
            return Reply::code("invalid_arguments");
        }
        if self.active() {
            return Reply::code("sync_busy");
        }
        if !self.host.pack.join("pack.json").is_file() {
            return Reply::code("pack_unavailable");
        }
        let started = now_ms();
        self.sequence += 1;
        let id = format!("{}-{started}-{}", std::process::id(), self.sequence);
        if self.live.active() {
            let session = Sync {
                id,
                uid,
                started,
                state: "starting",
                result: Value::Null,
                worker: None,
                watching_until: Some(started + u64::from(timeout) * 1000),
                cancel: Arc::new(AtomicBool::new(false)),
            };
            let reply = Reply::new("ok", session.view());
            self.session = Some(session);
            return reply;
        }
        let (send, receive) = mpsc::channel();
        let cancel = Arc::new(AtomicBool::new(false));
        let stop = cancel.clone();
        let pack = self.host.pack.clone();
        if thread::Builder::new()
            .name("moongazer-headless-sync".to_owned())
            .spawn(move || {
                let outcome = capture::run(
                    &pack,
                    uid,
                    Duration::from_secs(timeout.into()),
                    authorize,
                    compatible,
                    &stop,
                    &send,
                );
                let _ = send.send(Update::Finished(outcome));
            })
            .is_err()
        {
            return Reply::code("capture_failed");
        }
        let session = Sync {
            id,
            uid,
            started,
            state: "starting",
            result: Value::Null,
            worker: Some(receive),
            watching_until: None,
            cancel,
        };
        let reply = Reply::new("ok", session.view());
        self.session = Some(session);
        reply
    }

    fn handle(&mut self, command: Command) -> Reply {
        if self.stopping && !matches!(&command, Command::Status | Command::Stop) {
            return Reply::code("core_stopping");
        }
        if matches!(
            &command,
            Command::Snapshot { .. }
                | Command::Import { .. }
                | Command::SnapshotDaily { .. }
                | Command::SnapshotDayState { .. }
                | Command::SnapshotDays { .. }
                | Command::DesktopSnapshots
                | Command::SnapshotDocument { .. }
                | Command::DesktopSnapshotExport { .. }
                | Command::DesktopSnapshotImport { .. }
                | Command::DesktopTimeline { .. }
        ) {
            self.release_at = Some(Instant::now() + QUERY_IDLE);
        }
        match command {
            Command::Status => Reply::new(
                "ok",
                json!({
                    "pid":std::process::id(),"state":if self.stopping {"stopping"} else {"ready"},
                    "sync":self.session.as_ref().map(Sync::view), "desktop":true,
                }),
            ),
            Command::Stop => {
                self.stopping = true;
                self.live.stop();
                if let Some(session) = &mut self.session {
                    session.stop();
                }
                Reply::new("ok", json!({"state":"stopping"}))
            }
            Command::SyncStart {
                uid,
                timeout,
                authorize,
                compatible,
            } => self.start_sync(uid, timeout, authorize, compatible),
            Command::SyncStop { session } => {
                let Some(current) = self
                    .session
                    .as_mut()
                    .filter(|current| current.id == session)
                else {
                    return Reply::code("session_missing");
                };
                current.stop();
                Reply::new("ok", current.view())
            }
            Command::SyncStatus { session } => {
                let Some(current) = self
                    .session
                    .as_mut()
                    .filter(|current| current.id == session)
                else {
                    return Reply::code("session_missing");
                };
                Reply::new("ok", current.view())
            }
            Command::Import { uid, leyline } => {
                let outcome = snapshots::save(&mut self.host.db(), uid, &leyline, None);
                match outcome {
                    Ok(result) => {
                        crate::daily::prime_saved(&self.host, uid, &result);
                        self.host.emit("snapshots-changed", ());
                        Reply::new("ok", result)
                    }
                    Err(error) => Reply::code(error),
                }
            }
            Command::Snapshot {
                uid,
                section,
                max_age,
                artifact_query,
            } => snapshots::snapshot(
                &self.host.db(),
                uid,
                section,
                max_age,
                artifact_query.as_ref(),
            ),
            Command::DesktopPoll { after } => {
                let mut updates = self.host.updates(after);
                updates["pid"] = json!(std::process::id());
                Reply::new("ok", updates)
            }
            Command::DesktopCaptureStatus => Reply::new("ok", json!(self.live.status())),
            Command::DesktopCaptureChanges => Reply::new("ok", json!(self.live.batches())),
            Command::DesktopCaptureStart {
                authorize,
                remember,
                wish_auto_read,
            } => {
                if self.live.active() {
                    return Reply::new("ok", Value::Null);
                }
                if self.active() {
                    return Reply::code("sync_busy");
                }
                if !self.live.start(StartOptions {
                    authorize,
                    remember,
                    wish_auto_read,
                }) {
                    return Reply::code("capture_failed");
                }
                Reply::new("ok", Value::Null)
            }
            Command::DesktopCaptureMethod { method } => {
                if let Err(error) = self
                    .host
                    .db()
                    .set_setting("sync.captureMethod", &json!(method).to_string())
                {
                    tracing::warn!(%error, "could not save capture method");
                    return Reply::code("storage_error");
                }
                self.live.set_method(method);
                Reply::new("ok", Value::Null)
            }
            Command::DesktopNpcapInstalled => {
                self.live.npcap_installed();
                Reply::new("ok", Value::Null)
            }
            Command::DesktopWishRefresh { all } => {
                Reply::new("ok", json!(self.live.refresh_wishes(all)))
            }
            Command::DesktopWishLink { url } => {
                Reply::new("ok", json!(self.live.read_wish_link(url)))
            }
            Command::DesktopWishCopyLink => Reply::new("ok", json!(self.live.wish_link())),
            Command::DesktopCaptureStop => {
                self.live.stop();
                Reply::new("ok", Value::Null)
            }
            Command::DesktopWishCancel => {
                self.live.cancel_wish_read();
                Reply::new("ok", Value::Null)
            }
            Command::DesktopCaptureSave => {
                self.live.save();
                Reply::new("ok", Value::Null)
            }
            Command::DesktopWishAutoRead { on } => {
                self.live.set_wish_auto_read(on);
                Reply::new("ok", Value::Null)
            }
            Command::DesktopWishRecords { uid } => desktop_reply(self.wish_records(uid)),
            Command::DesktopWishDeleteArchive {
                uid,
                ordinary,
                ugc,
                local_ordinary,
                local_ugc,
            } => match self
                .live
                .delete_wish_archive(crate::capture::service::ArchiveSelection {
                    uid,
                    ordinary,
                    ugc,
                    local_ordinary,
                    local_ugc,
                }) {
                Ok(result) => Reply::new("ok", json!(result)),
                Err(error) => Reply::new("storage_error", json!(error)),
            },
            Command::DesktopGrant => self.grant_state(),
            Command::DesktopRevokeGrant => self.revoke_grant(),
            Command::SnapshotDays { uid, from, to } => {
                crate::daily::days(&self.host, uid, &from, &to)
            }
            Command::SnapshotDaily { uid, day, full } => {
                crate::daily::query(&self.host, uid, &day, full)
            }
            Command::SnapshotDayState { uid, day } => crate::daily::state(&self.host, uid, &day),
            Command::DesktopSnapshots => desktop_reply(self.host.list().map(|rows| json!(rows))),
            Command::DesktopSnapshotImport {
                text,
                modified_at,
                confirmed,
            } => self.host.import(&text, modified_at, confirmed),
            Command::SnapshotDocument { id } => {
                desktop_reply(self.host.export(id).map(|doc| doc.unwrap_or(Value::Null)))
            }
            Command::DesktopSnapshotExport { id } => desktop_reply(
                self.host
                    .export(id)
                    .map(|doc| doc.map_or(Value::Null, |value| Value::String(value.to_string()))),
            ),
            Command::DesktopTimeline { session } => desktop_reply(self.host.timeline(session)),
            Command::DesktopSnapshotKeep { id } => self.change_snapshots(|db| db.keep(id)),
            Command::DesktopSnapshotDelete { id } => self.change_snapshots(|db| db.delete(id)),
            Command::DesktopAccountDelete { uid } => self.change_snapshots(|db| {
                let keys = uid
                    .map(|uid| vec![format!("wishes.readAt:{uid}")])
                    .unwrap_or_default();
                db.delete_account(uid, &[], &keys).map(|_| ())
            }),
        }
    }

    fn wish_records(&self, uid: u64) -> Result<Value> {
        let db = self.host.db();
        let read_at = db
            .setting(&format!("wishes.readAt:{uid}"))?
            .and_then(|at| at.parse::<i64>().ok());
        let rows: Vec<_> = db
            .wishes(uid)?
            .into_iter()
            .map(|wish| {
                json!([
                    wish.id.to_string(),
                    wish.gacha_type,
                    wish.item_id,
                    0, // Keep the legacy rank slot in the IPC response.
                    wish.time,
                    wish.name,
                    wish.item_type,
                ])
            })
            .collect();
        let ugc: Vec<_> = db
            .ugc_wishes(uid)?
            .into_iter()
            .map(|wish| {
                json!([
                    wish.id.to_string(),
                    wish.schedule_id,
                    wish.op_gacha_type,
                    wish.item_id,
                    wish.item_name,
                    wish.item_type,
                    wish.rank,
                    wish.time,
                    wish.is_up,
                ])
            })
            .collect();
        let live: Vec<_> = db
            .live_wishes(uid)?
            .into_iter()
            .map(|wish| {
                json!([
                    wish.gacha_type,
                    wish.item_id,
                    wish.time,
                    wish.place,
                    wish.radiance
                ])
            })
            .collect();
        let radiance: Vec<_> = db
            .radiance_marks(uid)?
            .into_iter()
            .map(|(id, mark)| json!([id.to_string(), mark as u8]))
            .collect();
        Ok(
            json!({"records": rows, "ugc": ugc, "live": live, "radiance": radiance, "readAt": read_at}),
        )
    }

    fn change_snapshots(&self, change: impl FnOnce(&mut Db) -> Result<()>) -> Reply {
        let result = change(&mut self.host.db());
        if result.is_ok() {
            self.host.emit("snapshots-changed", ());
        }
        desktop_reply(result.map(|()| Value::Null))
    }

    fn grant_state(&self) -> Reply {
        let grant = capture::grant::Grant::for_user(capture::GRANT_ID);
        Reply::new(
            "ok",
            json!({
                "available": grant.is_some(),
                "state": grant.and_then(|grant| grant.state().ok())
            }),
        )
    }

    fn revoke_grant(&self) -> Reply {
        use crate::win::capture::ElevateError;
        if self.active() || self.live.active() {
            return Reply::code("sync_on");
        }
        let Some(grant) = capture::grant::Grant::for_user(capture::GRANT_ID) else {
            return Reply::new("ok", Value::Null);
        };
        let result = grant
            .exe()
            .is_ok_and(|exe| exe.exists())
            .then(|| grant.revoke_elevated(None));
        match result {
            Some(Err(ElevateError::Declined)) => Reply::code("declined"),
            Some(Err(ElevateError::Failed(_))) => Reply::code("grant_failed"),
            _ => Reply::new("ok", Value::Null),
        }
    }

    fn connection(&mut self, listener: &File) {
        let reply = match pipe::read::<Request>(listener) {
            Ok(request) if request.version == VERSION => self.handle(request.command),
            Ok(_) => Reply::code("incompatible_protocol"),
            Err(_) => Reply::code("invalid_request"),
        };
        if pipe::write(listener, &reply).is_ok() {
            let _ = pipe::acknowledge(listener);
        }
        pipe::disconnect(listener);
    }
}

fn desktop_reply(result: Result<Value>) -> Reply {
    match result {
        Ok(data) => Reply::new("ok", data),
        Err(error) => {
            tracing::warn!(%error, "Core desktop command failed");
            Reply::code("storage_error")
        }
    }
}

pub fn run(data: &Path, pack: PathBuf) -> Result<()> {
    // Claim the pipe before opening SQLite, including during concurrent starts.
    let listener = pipe::listen(&pipe::name()?).context("opening Core pipe")?;
    let host = Arc::new(Host::open(&data.join("moongazer-core.db"), pack)?);
    let live = AutoSync::spawn(host.clone())?;
    let mut core = Core {
        host,
        live,
        session: None,
        sequence: 0,
        stopping: false,
        release_at: None,
    };
    loop {
        if let Some(session) = &mut core.session {
            let reading = session.worker.is_some();
            session.poll(&core.host, &core.live);
            if reading && session.worker.is_none() {
                core.release_at = Some(Instant::now() + QUERY_IDLE);
            }
        }
        if core.stopping && !core.active() && !core.live.active() {
            if core
                .session
                .as_ref()
                .is_some_and(|session| session.state == "cleanup_unconfirmed")
            {
                anyhow::bail!("capture cleanup unconfirmed");
            }
            return Ok(());
        }
        core.release_memory_when_idle();
        if pipe::accept(&listener)? {
            core.connection(&listener);
        } else {
            thread::sleep(Duration::from_millis(20));
        }
    }
}
