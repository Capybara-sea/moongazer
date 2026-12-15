// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Windows calls for starting the sync helper without the elevation prompt
//! (`capture::grant`): this process's token, folders from the machine's own
//! registry (never from environment variables, which the user can change),
//! and which exe a process runs.

use std::ffi::OsString;
use std::io;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::{Path, PathBuf};

use windows_sys::Win32::Foundation::{ERROR_SUCCESS, HANDLE, LocalFree};
use windows_sys::Win32::Security::Authorization::{
    ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1, SE_FILE_OBJECT,
    SetNamedSecurityInfoW,
};
use windows_sys::Win32::Security::{
    ACL, DACL_SECURITY_INFORMATION, GetSecurityDescriptorDacl, GetSecurityDescriptorOwner,
    GetSidIdentifierAuthority, GetSidSubAuthority, GetSidSubAuthorityCount, GetTokenInformation,
    OWNER_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID,
    TOKEN_ELEVATION_TYPE, TOKEN_INFORMATION_CLASS, TOKEN_QUERY, TOKEN_USER, TokenElevationType,
    TokenElevationTypeLimited, TokenSessionId, TokenUser,
};
use windows_sys::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, QueryFullProcessImageNameW,
};

use super::wide;

fn token() -> io::Result<OwnedHandle> {
    let mut token: HANDLE = std::ptr::null_mut();
    // SAFETY: the pseudo handle of this process needs no closing; `token`
    // outlives the call.
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw mut token) } == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the call above opened the handle for this caller.
    Ok(unsafe { OwnedHandle::from_raw_handle(token) })
}

/// Reads a token information class of a fixed size.
fn token_value<T: Default>(class: TOKEN_INFORMATION_CLASS) -> io::Result<T> {
    let token = token()?;
    let mut value = T::default();
    let mut length = 0;
    // SAFETY: `value` is a T the size passed, for a class that fills exactly a T.
    let ok = unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            class,
            (&raw mut value).cast(),
            size_of::<T>().try_into().unwrap_or(u32::MAX),
            &raw mut length,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(value)
}

/// Whether this process runs with the limited half of an administrator's
/// token: the user is an administrator, and elevating needs only a yes.
pub fn limited_admin() -> bool {
    token_value::<TOKEN_ELEVATION_TYPE>(TokenElevationType)
        .is_ok_and(|kind| kind == TokenElevationTypeLimited)
}

/// The Windows session this process runs in.
pub fn session_id() -> io::Result<u32> {
    token_value::<u32>(TokenSessionId)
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

/// A text value under HKEY_LOCAL_MACHINE, which only administrators change.
fn machine_text(key: &str, value: &str) -> io::Result<String> {
    let key = wide(key);
    let value = wide(value);
    let mut buffer = vec![0u16; 1024];
    let mut bytes = u32::try_from(buffer.len() * 2).unwrap_or(u32::MAX);
    // SAFETY: both names are NUL-terminated UTF-16 that outlive the call, and
    // the buffer holds `bytes` bytes.
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &raw mut bytes,
        )
    };
    if status != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(status.cast_signed()));
    }
    let length = buffer
        .iter()
        .position(|&unit| unit == 0)
        .unwrap_or(buffer.len());
    Ok(String::from_utf16_lossy(&buffer[..length]))
}

/// "C:\Program Files": only administrators can write in it.
pub fn program_files() -> io::Result<PathBuf> {
    machine_text(
        r"SOFTWARE\Microsoft\Windows\CurrentVersion",
        "ProgramFilesDir",
    )
    .map(PathBuf::from)
}

/// System32's schtasks.exe.
pub fn schtasks() -> io::Result<PathBuf> {
    let root = machine_text(
        r"SOFTWARE\Microsoft\Windows NT\CurrentVersion",
        "SystemRoot",
    )?;
    Ok(PathBuf::from(root).join("System32").join("schtasks.exe"))
}

/// Makes administrators the owner of `dir` and gives it, and through
/// inheritance everything in it, a fixed access list: SYSTEM and
/// administrators may change it, everyone else may only read and run. Run
/// elevated, on the folder elevated code runs from, whatever it allowed before.
pub fn lock_folder(dir: &Path) -> io::Result<()> {
    const SDDL: &str = "O:BAD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;0x1200a9;;;BU)";
    let sddl = wide(SDDL);
    let mut descriptor: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
    // SAFETY: `sddl` is NUL-terminated UTF-16 that outlives the call; the
    // descriptor it allocates is freed below.
    let ok = unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            SDDL_REVISION_1,
            &raw mut descriptor,
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    let result = apply_descriptor(dir, descriptor);
    // SAFETY: the descriptor came from the call above, which allocates with LocalAlloc.
    unsafe { LocalFree(descriptor) };
    result
}

fn apply_descriptor(dir: &Path, descriptor: PSECURITY_DESCRIPTOR) -> io::Result<()> {
    let mut owner: PSID = std::ptr::null_mut();
    let mut dacl: *mut ACL = std::ptr::null_mut();
    let (mut present, mut defaulted) = (0, 0);
    // SAFETY: `descriptor` is valid; the pointers it fills point into it,
    // which outlives their use here.
    let ok = unsafe {
        GetSecurityDescriptorOwner(descriptor, &raw mut owner, &raw mut defaulted) != 0
            && GetSecurityDescriptorDacl(
                descriptor,
                &raw mut present,
                &raw mut dacl,
                &raw mut defaulted,
            ) != 0
    };
    if !ok {
        return Err(io::Error::last_os_error());
    }
    let path: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `path` is NUL-terminated UTF-16 and the owner and list point
    // into the descriptor; all outlive the call.
    let status = unsafe {
        SetNamedSecurityInfoW(
            path.as_ptr(),
            SE_FILE_OBJECT,
            OWNER_SECURITY_INFORMATION
                | DACL_SECURITY_INFORMATION
                | PROTECTED_DACL_SECURITY_INFORMATION,
            owner,
            std::ptr::null_mut(),
            dacl,
            std::ptr::null(),
        )
    };
    if status != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(status.cast_signed()));
    }
    Ok(())
}

/// Opens process `pid` to wait for it and read its exit code, and tells
/// which exe it runs. Works on an elevated process too.
pub fn open_process(pid: u32) -> io::Result<(OwnedHandle, PathBuf)> {
    query_process(pid, PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE)
}

/// The launcher needs only the image path, never a wait or memory access.
pub fn image_path(pid: u32) -> io::Result<PathBuf> {
    query_process(pid, PROCESS_QUERY_LIMITED_INFORMATION).map(|(_, path)| path)
}

fn query_process(pid: u32, access: u32) -> io::Result<(OwnedHandle, PathBuf)> {
    // SAFETY: plain arguments; a null result is checked.
    let handle = unsafe { OpenProcess(access, 0, pid) };
    if handle.is_null() {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the call above opened the handle for this caller.
    let process = unsafe { OwnedHandle::from_raw_handle(handle) };
    let mut buffer = vec![0u16; 32 * 1024];
    let mut length = u32::try_from(buffer.len()).unwrap_or(u32::MAX);
    // SAFETY: the handle is open with the access the call needs, and the
    // buffer holds `length` UTF-16 units.
    let ok = unsafe {
        QueryFullProcessImageNameW(
            process.as_raw_handle(),
            PROCESS_NAME_WIN32,
            buffer.as_mut_ptr(),
            &raw mut length,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    let length = usize::try_from(length).unwrap_or(0).min(buffer.len());
    Ok((
        process,
        PathBuf::from(OsString::from_wide(&buffer[..length])),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_machine_folders_come_from_the_registry() {
        assert!(program_files().unwrap().join("Common Files").is_dir());
        assert!(schtasks().unwrap().is_file());
    }

    #[test]
    fn the_user_sid_reads_as_text() {
        let sid = user_sid().unwrap();
        assert!(sid.starts_with("S-1-5-"));
        assert!(sid[4..].split('-').all(|part| part.parse::<u64>().is_ok()));
    }

    #[test]
    fn a_process_tells_which_exe_it_runs() {
        let (_, image) = open_process(std::process::id()).unwrap();
        assert_eq!(image_path(std::process::id()).unwrap(), image);
        let this = std::env::current_exe().unwrap();
        assert!(image.as_os_str().eq_ignore_ascii_case(this.as_os_str()));
    }
}
