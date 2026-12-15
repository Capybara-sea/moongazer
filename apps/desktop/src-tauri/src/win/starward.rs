// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Resolve the current user's protocol handler without starting it.

use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::path::Path;

use windows_sys::Win32::UI::Shell::{
    ASSOCF_IS_PROTOCOL, ASSOCF_VERIFY, ASSOCSTR_EXECUTABLE, AssocQueryStringW, SEE_MASK_FLAG_NO_UI,
    SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, ShellExecuteExW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows_sys::core::w;

use super::wide;

fn is_handler(path: &Path) -> bool {
    path.is_absolute()
        && path
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("Starward.exe"))
        && path.is_file()
}

pub fn available() -> bool {
    // Ask the shell to resolve per-user overrides and machine-wide registrations
    // the same way it will for ShellExecuteExW. Reject stale uninstall entries.
    let mut len = 32_768u32;
    let mut path = vec![0u16; len as usize];
    // SAFETY: both input strings are terminated, and path has len writable UTF-16 units.
    let hr = unsafe {
        AssocQueryStringW(
            ASSOCF_IS_PROTOCOL | ASSOCF_VERIFY,
            ASSOCSTR_EXECUTABLE,
            w!("starward"),
            w!("open"),
            path.as_mut_ptr(),
            &raw mut len,
        )
    };
    if hr != 0 {
        return false;
    }
    let Some(end) = path.iter().position(|&unit| unit == 0) else {
        return false;
    };
    is_handler(Path::new(&OsString::from_wide(&path[..end])))
}

/// The URI is built by the native launcher, never supplied by the webview.
/// An already-running Starward can receive it without a new process handle.
pub fn send_playtime(uri: &str) -> bool {
    let uri = wide(uri);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>()
            .try_into()
            .unwrap_or(u32::MAX),
        fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
        lpVerb: w!("open"),
        lpFile: uri.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..SHELLEXECUTEINFOW::default()
    };
    // SAFETY: info has the correct size and both strings outlive the synchronous call.
    unsafe { ShellExecuteExW(&raw mut info) != 0 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requires_an_existing_starward_handler() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("STARWARD.EXE");
        assert!(!is_handler(&file));
        std::fs::write(&file, []).unwrap();
        assert!(is_handler(&file));
        assert!(!is_handler(Path::new("Starward.exe")));
        assert!(!is_handler(&std::env::current_exe().unwrap()));
    }
}
