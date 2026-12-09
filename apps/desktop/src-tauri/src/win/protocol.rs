// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

pub(crate) fn notify_association_changed() {
    use windows_sys::Win32::UI::Shell::{SHCNE_ASSOCCHANGED, SHCNF_IDLIST, SHChangeNotify};
    // SAFETY: association changes take no item pointers.
    unsafe {
        SHChangeNotify(
            SHCNE_ASSOCCHANGED as i32,
            SHCNF_IDLIST,
            std::ptr::null(),
            std::ptr::null(),
        )
    };
}

#[cfg(test)]
pub(crate) fn launch_test_class(key: &winreg::RegKey) -> std::path::PathBuf {
    use std::io;
    use std::mem::size_of;
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use windows_sys::Win32::System::Threading::{GetProcessId, WaitForSingleObject};
    use windows_sys::Win32::UI::Shell::{
        SEE_MASK_CLASSKEY, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
        ShellExecuteExW,
    };

    let url: Vec<_> = "moongazer://oauth/hutao/callback?state=test\0"
        .encode_utf16()
        .collect();
    let mut launch = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_CLASSKEY | SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI,
        hkeyClass: key.raw_handle() as _,
        lpFile: url.as_ptr(),
        ..Default::default()
    };
    // SAFETY: the class handle and terminated URL outlive the call.
    let launched = unsafe { ShellExecuteExW(&raw mut launch) };
    assert_ne!(launched, 0, "{}", io::Error::last_os_error());
    assert!(!launch.hProcess.is_null());
    // SAFETY: SEE_MASK_NOCLOSEPROCESS transfers the returned process handle.
    let process = unsafe { OwnedHandle::from_raw_handle(launch.hProcess) };
    // SAFETY: both calls borrow the live child handle.
    let pid = unsafe { GetProcessId(process.as_raw_handle()) };
    let (_, image) = crate::win::grant::open_process(pid).unwrap();
    // SAFETY: the owned process handle remains open until the wait completes.
    let waited = unsafe { WaitForSingleObject(process.as_raw_handle(), 10000) };
    assert_eq!(waited, 0);
    image
}
