// SPDX-License-Identifier: MIT
//! Core owns the capture helpers and decoder for both continuous and one-shot sync.
#![allow(dead_code, unsafe_code)]

// Compile the same decoders and Windows helper sources as the desktop app.
#[path = "../../../apps/desktop/src-tauri/src/capture/anecdotes.rs"]
mod anecdotes;
#[path = "../../../apps/desktop/src-tauri/src/capture/backend.rs"]
mod backend;
#[path = "../../../apps/desktop/src-tauri/src/capture/carry.rs"]
mod carry;
#[path = "../../../apps/desktop/src-tauri/src/capture/causes.rs"]
mod causes;
#[path = "../../../apps/desktop/src-tauri/src/capture/collections.rs"]
mod collections;
#[path = "../../../apps/desktop/src-tauri/src/capture/commissions.rs"]
mod commissions;
#[path = "../../../apps/desktop/src-tauri/src/capture/decoder.rs"]
mod decoder;
#[path = "../../../apps/desktop/src-tauri/src/capture/events.rs"]
mod events;
#[path = "../../../apps/desktop/src-tauri/src/capture/expeditions.rs"]
mod expeditions;
#[path = "../../../apps/desktop/src-tauri/src/capture/formulas.rs"]
mod formulas;
#[path = "../../../apps/desktop/src-tauri/src/capture/furnishings.rs"]
mod furnishings;
pub(crate) mod grant;
pub mod helper;
#[path = "../../../apps/desktop/src-tauri/src/capture/ipc.rs"]
mod ipc;
mod link;
#[path = "../../../apps/desktop/src-tauri/src/capture/pack.rs"]
pub(crate) mod pack;
pub(crate) mod service;
#[path = "../../../apps/desktop/src-tauri/src/capture/settle.rs"]
mod settle;
#[path = "../../../apps/desktop/src-tauri/src/capture/stall.rs"]
mod stall;
#[path = "../../../apps/desktop/src-tauri/src/capture/takeoff.rs"]
mod takeoff;
mod ugc_wishes;
mod wishes;
#[path = "../../../apps/desktop/src-tauri/src/capture/worker.rs"]
mod worker;

pub use backend::{npcap_admin_only, npcap_installed};
pub use wishes::ItemIds;

use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender, TrySendError};
use std::time::{Duration, Instant};

use decoder::Decoder;
use grant::Grant;
use ipc::{Command, Report};
use link::{Link, LinkError};
use pack::{Files, Pack};
use settle::Settle;

pub const GRANT_ID: &str = "moongazer.core";

pub enum Update {
    Ready,
    Finished(Result<Captured, &'static str>),
}

pub struct Captured {
    pub json: String,
    pub partial: bool,
}

pub(crate) fn pack(dir: &Path) -> anyhow::Result<Pack> {
    let manifest = fs::read(dir.join("pack.json"))?;
    let keys = fs::read(dir.join("gi.json"))?;
    let game_data = fs::read(dir.join("game_data.gz"))?;
    let cities = fs::read(dir.join("commission-cities.json"))?;
    let rewards = fs::read(dir.join("commission-rewards.json"))?;
    let formulas = fs::read(dir.join("formula-items.json"))?;
    let names = fs::read(dir.join("item-names.json")).or_else(|err| {
        if err.kind() != std::io::ErrorKind::NotFound {
            return Err(err);
        }
        let legacy = fs::read(dir.join("item-names-chs.json"))?;
        Ok([b"[".as_slice(), &legacy, b"]"].concat())
    })?;
    Pack::read(&Files {
        manifest: &manifest,
        keys: &keys,
        game_data: &game_data,
        commission_cities: &cities,
        commission_rewards: &rewards,
        formula_items: &formulas,
        item_names: &names,
    })
}

pub fn run(
    pack_dir: &Path,
    uid: u64,
    timeout: Duration,
    authorize: bool,
    compatible: bool,
    cancel: &AtomicBool,
    updates: &Sender<Update>,
) -> Result<Captured, &'static str> {
    let deadline = Instant::now() + timeout;
    let mut decoder = Decoder::new(pack(pack_dir).map_err(|_| "pack_unavailable")?);
    let grant = Grant::for_user(GRANT_ID).ok_or("authorization_required")?;
    let (send, receive) = mpsc::sync_channel(2048);
    let lost = std::sync::Arc::new(AtomicBool::new(false));
    let writer_lost = lost.clone();
    let deliver = move |report| {
        if matches!(send.try_send(report), Err(TrySendError::Full(_))) {
            writer_lost.store(true, Ordering::Relaxed);
        }
    };
    if cancel.load(Ordering::Relaxed) {
        return Err("cancelled");
    }
    let mut link = if authorize {
        Link::open(None, Some(&grant), deliver)
    } else {
        Link::open_granted(&grant, deliver)
    }
    .map_err(|error| match error {
        LinkError::Declined => "authorization_required",
        LinkError::Failed(_) => "helper_unavailable",
    })?;
    let result = (|| {
        link.send(&Command::Start {
            compatible,
            narrow: false,
            etw: false,
            npcap: false,
        })
        .map_err(|_| "helper_unavailable")?;
        let mut settle = Settle::default();
        let mut ready = false;
        let mut wrong_uid_seen = false;
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err("cancelled");
            }
            if Instant::now() >= deadline {
                return Err(if wrong_uid_seen {
                    "uid_mismatch"
                } else {
                    "sync_timeout"
                });
            }
            if lost.load(Ordering::Relaxed) {
                return Err("capture_overloaded");
            }
            match receive.recv_timeout(Duration::from_millis(100)) {
                Ok(Some(Report::Started { .. })) if !ready => {
                    ready = true;
                    updates.send(Update::Ready).map_err(|_| "cancelled")?;
                }
                Ok(Some(Report::Frame(frame))) if ready => {
                    let fed = decoder.feed(frame, now_ms());
                    if fed.new_login || fed.reset {
                        settle = Settle::default();
                    }
                    if fed.data {
                        settle.on_data(Instant::now(), decoder.login_parts());
                    }
                }
                Ok(Some(Report::Merged)) if !compatible => {
                    return Err("compatible_capture_required");
                }
                Ok(Some(Report::Failed(_)) | None) | Err(RecvTimeoutError::Disconnected) => {
                    return Err("capture_failed");
                }
                _ => {}
            }
            if settle.poll(Instant::now(), decoder.login_parts()) {
                let export = decoder
                    .export(now_ms())
                    .map_err(|_| "snapshot_failed")?
                    .ok_or("snapshot_failed")?;
                if export.account.uid.map(u64::from) != Some(uid) {
                    // BetterGI may open the last account before it switches.
                    // A new login resets the settle timer and can satisfy the request.
                    wrong_uid_seen = true;
                    continue;
                }
                return Ok(Captured {
                    json: export.json,
                    partial: export.left_out.is_some(),
                });
            }
        }
    })();
    if !link.close(Duration::from_secs(5)) {
        return Err("cleanup_unconfirmed");
    }
    result
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| {
            elapsed.as_millis().try_into().unwrap_or(u64::MAX)
        })
}
