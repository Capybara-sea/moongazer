// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! A successful read authorizes just one follow-up for that item and login.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use super::{Error, Target};
use crate::capture::service::{AutoSync, Phase};

pub(super) static LAST: Mutex<Option<Review>> = Mutex::new(None);
static CANCELLED: AtomicU64 = AtomicU64::new(0);

pub(super) struct Review {
    pub at: Instant,
    pub login: u64,
    pub index: usize,
    pub target: Target,
    pub english: bool,
    pub pid: u32,
    pub point: (f32, f32),
}

impl Review {
    pub fn check(
        &self,
        targets: &[Target],
        index: usize,
        login: Option<u64>,
        english: bool,
    ) -> Result<(), Error> {
        if self.at.elapsed() > Duration::from_secs(60)
            || login != Some(self.login)
            || self.index != index
            || targets.get(index) != Some(&self.target)
            || self.english != english
        {
            return Err(Error::Changed);
        }
        Ok(())
    }
}

pub(super) fn login(app: &AppHandle) -> Option<u64> {
    let status = app.state::<AutoSync>().status();
    if status.phase == Phase::Connected && status.entered && status.settled {
        status.login_at
    } else {
        None
    }
}

pub(super) fn generation() -> u64 {
    CANCELLED.load(Ordering::Acquire)
}

pub(super) fn cancel() {
    CANCELLED.fetch_add(1, Ordering::AcqRel);
    if let Ok(mut last) = LAST.try_lock() {
        *last = None;
    }
}
