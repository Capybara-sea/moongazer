// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio

//! One per-user, machine-local Windows Credential Manager entry. Never use a file fallback.

use super::{RestoreError, oauth::Grant};
use std::sync::OnceLock;

// Tauri's single-instance boundary is the app identifier. A side-by-side debug/test app
// must never share an otherwise identical rotating grant with the installed application.
static TARGET: OnceLock<Vec<u16>> = OnceLock::new();

pub(super) fn initialize(identifier: &str) -> Result<(), RestoreError> {
    if identifier.is_empty()
        || identifier.len() > 256
        || !identifier
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_'))
    {
        return Err(RestoreError::CredentialStore);
    }
    let target: Vec<_> = format!("{identifier}/HutaoDesktopOAuth/v1")
        .encode_utf16()
        .chain(Some(0))
        .collect();
    if TARGET.get_or_init(|| target.clone()) == &target {
        Ok(())
    } else {
        Err(RestoreError::CredentialStore)
    }
}

#[cfg(windows)]
mod native {
    #![allow(
        unsafe_code,
        reason = "WinCred owns its returned allocation and has no safe std wrapper"
    )]
    use super::*;
    use windows_sys::Win32::Foundation::{ERROR_NOT_FOUND, GetLastError};
    use windows_sys::Win32::Security::Credentials::{
        CRED_MAX_CREDENTIAL_BLOB_SIZE, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW,
        CredDeleteW, CredFree, CredReadW, CredWriteW,
    };

    fn name() -> Result<*const u16, RestoreError> {
        TARGET
            .get()
            .map(|v| v.as_ptr())
            .ok_or(RestoreError::CredentialStore)
    }

    pub(super) fn load() -> Result<Option<Grant>, RestoreError> {
        let name = name()?;
        let mut raw = std::ptr::null_mut();
        // SAFETY: name is static and NUL-terminated; raw is a valid output pointer.
        if unsafe { CredReadW(name, CRED_TYPE_GENERIC, 0, &mut raw) } == 0 {
            // SAFETY: read last error on the thread which made the failing call.
            return if unsafe { GetLastError() } == ERROR_NOT_FOUND {
                Ok(None)
            } else {
                Err(RestoreError::CredentialStore)
            };
        }
        // SAFETY: Successful CredReadW supplies the allocation, valid until CredFree.
        let record = unsafe { &*raw };
        let result = if record.CredentialBlob.is_null()
            || record.CredentialBlobSize == 0
            || record.CredentialBlobSize > CRED_MAX_CREDENTIAL_BLOB_SIZE
        {
            Err(RestoreError::CredentialStore)
        } else {
            // SAFETY: WinCred supplies this blob pointer and the checked byte count.
            let bytes = unsafe {
                std::slice::from_raw_parts(
                    record.CredentialBlob,
                    record.CredentialBlobSize as usize,
                )
            };
            serde_json::from_slice(bytes)
                .map(Some)
                .map_err(|_| RestoreError::CredentialStore)
        };
        // SAFETY: Release exactly the successful CredReadW allocation once.
        unsafe { CredFree(raw.cast()) };
        result
    }

    pub(super) fn save(grant: &Grant) -> Result<(), RestoreError> {
        let name = name()?;
        let mut bytes = serde_json::to_vec(grant).map_err(|_| RestoreError::CredentialStore)?;
        if bytes.len() > CRED_MAX_CREDENTIAL_BLOB_SIZE as usize {
            return Err(RestoreError::CredentialStore);
        }
        let record = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: name.cast_mut(),
            CredentialBlobSize: bytes.len() as u32,
            CredentialBlob: bytes.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // SAFETY: All pointers reference live buffers for this synchronous call.
        if unsafe { CredWriteW(&record, 0) } == 0 {
            Err(RestoreError::CredentialStore)
        } else {
            Ok(())
        }
    }

    pub(super) fn remove() -> Result<(), RestoreError> {
        let name = name()?;
        // SAFETY: name identifies only our own NUL-terminated generic credential target.
        if unsafe { CredDeleteW(name, CRED_TYPE_GENERIC, 0) } != 0 ||
            // SAFETY: Last error belongs to this failed CredDeleteW on the current thread.
            unsafe { GetLastError() } == ERROR_NOT_FOUND
        {
            Ok(())
        } else {
            Err(RestoreError::CredentialStore)
        }
    }
}

pub(super) fn load() -> Result<Option<Grant>, RestoreError> {
    #[cfg(windows)]
    {
        native::load()
    }
    #[cfg(not(windows))]
    {
        Err(RestoreError::CredentialStore)
    }
}
pub(super) fn save(grant: &Grant) -> Result<(), RestoreError> {
    #[cfg(windows)]
    {
        native::save(grant)
    }
    #[cfg(not(windows))]
    {
        let _ = grant;
        Err(RestoreError::CredentialStore)
    }
}
pub(super) fn remove() -> Result<(), RestoreError> {
    #[cfg(windows)]
    {
        native::remove()
    }
    #[cfg(not(windows))]
    {
        Err(RestoreError::CredentialStore)
    }
}
