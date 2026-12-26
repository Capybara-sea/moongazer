// SPDX-License-Identifier: MIT

#![cfg(windows)]

mod capture;
pub mod core;
mod daily;
mod desktop;
pub mod snapshots;
pub mod wish_time;

#[allow(unsafe_code, dead_code)]
mod win;

pub use capture::helper::run_if_asked as run_capture_helper;
pub use capture::service::{GAME_PROCESSES, GameEvent, Phase as CapturePhase};
pub use capture::{ItemIds, npcap_admin_only, npcap_installed};
pub use moongazer_ipc::{api, client, pipe};
