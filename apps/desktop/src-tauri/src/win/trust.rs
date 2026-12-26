// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Checking who signed an executable before running it.

use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;

use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
use windows_sys::Win32::Security::Cryptography::{
    CERT_NAME_SIMPLE_DISPLAY_TYPE, CertGetNameStringW,
};
use windows_sys::Win32::Security::WinTrust::{
    WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_DATA_0, WINTRUST_FILE_INFO,
    WTD_CHOICE_FILE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE, WTD_STATEACTION_VERIFY, WTD_UI_NONE,
    WTHelperGetProvSignerFromChain, WTHelperProvDataFromStateData, WinVerifyTrust,
};

/// Whether `file` carries a valid Authenticode signature, trusted by
/// Windows, whose signer's name is `signer`.
pub fn signed_by(file: &Path, signer: &str) -> bool {
    verified_signer(file).as_deref() == Some(signer)
}

/// Obtain the publisher once, even when multiple publisher names are accepted.
pub fn verified_signer(file: &Path) -> Option<String> {
    let path: Vec<u16> = file.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>()
            .try_into()
            .unwrap_or(u32::MAX),
        pcwszFilePath: path.as_ptr(),
        ..WINTRUST_FILE_INFO::default()
    };
    let mut data = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>().try_into().unwrap_or(u32::MAX),
        dwUIChoice: WTD_UI_NONE,
        fdwRevocationChecks: WTD_REVOKE_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 {
            pFile: &raw mut info,
        },
        dwStateAction: WTD_STATEACTION_VERIFY,
        ..WINTRUST_DATA::default()
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    // SAFETY: `data` and what it points to outlive the call; no window.
    let verified = unsafe {
        WinVerifyTrust(
            INVALID_HANDLE_VALUE as _,
            &raw mut action,
            (&raw mut data).cast::<c_void>(),
        )
    } == 0;
    let named = if verified {
        signer_name(data.hWVTStateData)
    } else {
        None
    };
    data.dwStateAction = WTD_STATEACTION_CLOSE;
    // SAFETY: closes the state the verify above opened.
    unsafe {
        WinVerifyTrust(
            INVALID_HANDLE_VALUE as _,
            &raw mut action,
            (&raw mut data).cast::<c_void>(),
        )
    };
    named
}

/// The name on the signing certificate of a verified file's state.
fn signer_name(state: windows_sys::Win32::Foundation::HANDLE) -> Option<String> {
    // SAFETY: `state` is the verify's open state; the returned structures
    // belong to it and are read before it closes.
    unsafe {
        let provider = WTHelperProvDataFromStateData(state);
        if provider.is_null() {
            return None;
        }
        let signer = WTHelperGetProvSignerFromChain(provider, 0, 0, 0);
        if signer.is_null() || (*signer).csCertChain == 0 || (*signer).pasCertChain.is_null() {
            return None;
        }
        let cert = (*(*signer).pasCertChain).pCert;
        if cert.is_null() {
            return None;
        }
        let mut name = [0u16; 256];
        let length = CertGetNameStringW(
            cert,
            CERT_NAME_SIMPLE_DISPLAY_TYPE,
            0,
            std::ptr::null(),
            name.as_mut_ptr(),
            name.len().try_into().unwrap_or(0),
        );
        // The length counts the closing NUL.
        let length = usize::try_from(length).ok()?.checked_sub(1)?;
        Some(String::from_utf16_lossy(name.get(..length)?))
    }
}
