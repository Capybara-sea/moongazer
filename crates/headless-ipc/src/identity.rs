// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The current Windows user's identity, shared by the Core pipe and capture grant.

#![allow(unsafe_code)]

use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};

use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::Security::{
    GetSidIdentifierAuthority, GetSidSubAuthority, GetSidSubAuthorityCount, GetTokenInformation,
    TOKEN_QUERY, TOKEN_USER, TokenUser,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

pub fn token() -> io::Result<OwnedHandle> {
    let mut token: HANDLE = std::ptr::null_mut();
    // SAFETY: the pseudo handle of this process needs no closing; `token`
    // outlives the call.
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw mut token) } == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the call above opened the handle for this caller.
    Ok(unsafe { OwnedHandle::from_raw_handle(token) })
}

/// The user's SID as text, the same for the limited and the elevated token.
pub fn user_sid() -> io::Result<String> {
    let token = token()?;
    let mut length = 0;
    // SAFETY: a null buffer of length 0 only asks for the size needed.
    unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            TokenUser,
            std::ptr::null_mut(),
            0,
            &raw mut length,
        )
    };
    // u64s keep TOKEN_USER's pointer aligned.
    let mut buffer = vec![0u64; usize::try_from(length).unwrap_or(0).div_ceil(8)];
    // SAFETY: the buffer holds at least `length` bytes.
    let ok = unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            TokenUser,
            buffer.as_mut_ptr().cast(),
            length,
            &raw mut length,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the call filled the buffer with a TOKEN_USER whose SID points
    // into the same buffer, which stays alive while it is read.
    let sid = unsafe { (*buffer.as_ptr().cast::<TOKEN_USER>()).User.Sid };
    // SAFETY: `sid` is the valid SID above; these only read it.
    unsafe {
        let authority = (*GetSidIdentifierAuthority(sid)).Value;
        let authority = authority
            .iter()
            .fold(0u64, |value, &byte| value << 8 | u64::from(byte));
        let mut text = format!("S-1-{authority}");
        for n in 0..u32::from(*GetSidSubAuthorityCount(sid)) {
            text.push_str(&format!("-{}", *GetSidSubAuthority(sid, n)));
        }
        Ok(text)
    }
}
