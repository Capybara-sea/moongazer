// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

//! One per-user, machine-local Windows Credential Manager entry. Never use a file fallback.

use super::{RestoreError, oauth::Grant};
use crate::win::credentials;
use std::sync::OnceLock;

// Tauri's single-instance boundary is the app identifier. A side-by-side debug/test app
// must never share an otherwise identical rotating grant with the installed application.
static TARGET: OnceLock<String> = OnceLock::new();

pub(super) fn initialize(identifier: &str) -> Result<(), RestoreError> {
    if identifier.is_empty()
        || identifier.len() > 256
        || !identifier
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_'))
    {
        return Err(RestoreError::CredentialStore);
    }
    let target = format!("{identifier}/HutaoDesktopOAuth/v1");
    if TARGET.get_or_init(|| target.clone()) == &target {
        Ok(())
    } else {
        Err(RestoreError::CredentialStore)
    }
}

fn name() -> Result<&'static str, RestoreError> {
    TARGET
        .get()
        .map(String::as_str)
        .ok_or(RestoreError::CredentialStore)
}

pub(super) fn load() -> Result<Option<Grant>, RestoreError> {
    credentials::read(name()?)
        .map_err(|_| RestoreError::CredentialStore)?
        .map(|bytes| serde_json::from_slice(&bytes).map_err(|_| RestoreError::CredentialStore))
        .transpose()
}

pub(super) fn save(grant: &Grant) -> Result<(), RestoreError> {
    let bytes = serde_json::to_vec(grant).map_err(|_| RestoreError::CredentialStore)?;
    credentials::write(name()?, &bytes).map_err(|_| RestoreError::CredentialStore)
}

pub(super) fn remove() -> Result<(), RestoreError> {
    credentials::remove(name()?).map_err(|_| RestoreError::CredentialStore)
}
