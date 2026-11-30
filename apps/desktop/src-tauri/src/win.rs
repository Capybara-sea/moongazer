// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The app's Windows FFI: native dialogs that work without the webview, and
//! what auto sync needs from Windows.

pub mod capture;
pub mod grant;

use windows_sys::Win32::Globalization::GetUserDefaultUILanguage;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    IDYES, MB_ICONERROR, MB_ICONWARNING, MB_OK, MB_YESNO, MESSAGEBOX_STYLE, MessageBoxW,
};

/// Tells WebView2 whether the window shows. Minimizing or hiding the window
/// does not: the page kept drawing every frame and never saw itself hidden.
/// Told it is hidden, it stops drawing and its timers slow down.
pub fn set_webview_visible(window: &tauri::WebviewWindow, visible: bool) {
    let sent = window.with_webview(move |webview| {
        // SAFETY: the controller is a live COM pointer that wry hands out on
        // the thread it belongs to, which is where this runs.
        if let Err(err) = unsafe { webview.controller().SetIsVisible(visible) } {
            tracing::warn!(%err, "could not tell the webview whether it shows");
        }
    });
    if let Err(err) = sent {
        tracing::warn!(%err, "could not reach the webview");
    }
}

/// Whether Windows shows its own UI in Chinese.
pub fn system_is_chinese() -> bool {
    const LANG_CHINESE: u16 = 0x04;
    // SAFETY: takes no arguments and only reads the user's setting.
    let language = unsafe { GetUserDefaultUILanguage() };
    language & 0x3ff == LANG_CHINESE
}

pub fn error_box(title: &str, message: &str) {
    message_box(title, message, MB_OK | MB_ICONERROR);
}

/// A yes/no question; true when the user picks yes.
pub fn ask(title: &str, message: &str) -> bool {
    message_box(title, message, MB_YESNO | MB_ICONWARNING) == IDYES
}

fn message_box(title: &str, message: &str, style: MESSAGEBOX_STYLE) -> i32 {
    let title = wide(title);
    let message = wide(message);
    // SAFETY: both pointers are NUL-terminated UTF-16 buffers that outlive the
    // call, and a null owner window is allowed.
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            title.as_ptr(),
            style,
        )
    }
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}
