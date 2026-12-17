// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The sync helper's grant on Linux. There is no scheduled task to authorize:
//! every start asks for elevation through polkit, so a grant never exists and
//! the app always shows it as unavailable. The type and its methods stay so
//! the settings code is the same on every platform.

use std::path::PathBuf;

use anyhow::Result;

use crate::win::ElevateError;

/// The task and the copy of one app (by its identifier) for this user.
pub struct Grant;

/// Only syncing: the app does not start the game on Linux.
pub enum Job {
    Sync,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
#[allow(
    dead_code,
    reason = "the Windows grant has all three states; Linux always reports missing"
)]
pub enum State {
    Missing,
    Outdated,
    Ready,
}

impl Grant {
    /// Linux has no grant: the next start always asks through polkit.
    pub fn for_user(_identifier: &str, _job: Job) -> Option<Self> {
        None
    }

    pub fn exe(&self) -> std::io::Result<PathBuf> {
        Err(std::io::Error::new(
            std::io::ErrorKind::Unsupported,
            "the sync helper has no grant on Linux",
        ))
    }

    pub fn state(&self) -> Result<State> {
        Ok(State::Missing)
    }

    pub fn protected(&self) -> bool {
        false
    }

    pub fn foreign_folder(&self) -> Result<Option<PathBuf>> {
        Ok(None)
    }

    pub fn revoke_elevated(&self, _owner: Option<isize>) -> Result<(), ElevateError> {
        Ok(())
    }
}
