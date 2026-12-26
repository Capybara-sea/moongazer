// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Captures the visible game client in memory. No background window messages or
//! elevation: an input rejected by the desktop is reported to the caller.

mod ocr;
pub(crate) use ocr::recognize;

use account::games::Game;
use windows_sys::Win32::Foundation::{HWND, POINT, RECT};
use windows_sys::Win32::Graphics::Gdi::{
    BI_RGB, BITMAPINFO, BITMAPINFOHEADER, BitBlt, ClientToScreen, CreateCompatibleBitmap,
    CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC,
    SRCCOPY, SelectObject,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
    MOUSEINPUT, SendInput, VK_CONTROL, VK_ESCAPE, VK_LBUTTON, VK_MENU, VK_RBUTTON, VK_SHIFT,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetClientRect, GetCursorPos, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
    SetCursorPos, WindowFromPoint,
};

use super::capture::find_processes;
use crate::artifact_screen::{Error, Frame};
use crate::capture::service::GAME_PROCESSES;
use crate::games::sync;

#[derive(PartialEq, Eq)]
pub(crate) struct Window {
    handle: HWND,
    pub(crate) pid: u32,
    left: i32,
    top: i32,
    width: i32,
    height: i32,
}

impl Window {
    pub(crate) fn bounds(&self) -> (i32, i32, i32, i32) {
        (self.left, self.top, self.width, self.height)
    }

    fn capture_source(&self, names: &[&str]) -> (HWND, i32, i32) {
        // ZZZ can present its game surface separately from the window DC.
        // Copy just the foreground client rectangle in screen coordinates.
        if names == [sync::process(Game::Zzz)] {
            (std::ptr::null_mut(), self.left, self.top)
        } else {
            (self.handle, 0, 0)
        }
    }
}

pub(crate) fn foreground() -> Result<Window, Error> {
    foreground_for(&GAME_PROCESSES)
}

/// Finds the visible client for a game whose capture service is not the
/// Genshin synchroniser. The caller supplies one of the fixed process names
/// below, never user input.
pub(crate) fn foreground_process(name: &str) -> Result<Window, Error> {
    foreground_for(&[name])
}

fn foreground_for(names: &[&str]) -> Result<Window, Error> {
    let mut pid = 0;
    let mut rect = RECT::default();
    let mut origin = POINT::default();
    // SAFETY: a foreground window handle is only used for synchronous queries.
    // All output pointers refer to initialized local structures of the right size.
    let handle = unsafe {
        let handle = GetForegroundWindow();
        if handle.is_null()
            || IsIconic(handle) != 0
            || GetWindowThreadProcessId(handle, &mut pid) == 0
            || GetClientRect(handle, &mut rect) == 0
            || ClientToScreen(handle, &mut origin) == 0
        {
            return Err(Error::NoGame);
        }
        handle
    };
    if !find_processes(names, &mut Vec::new())
        .is_some_and(|games| games.iter().any(|game| game.pid == pid))
    {
        return Err(Error::NoGame);
    }
    let (width, height) = (rect.right, rect.bottom);
    if !(800..=7680).contains(&width) || !(450..=4320).contains(&height) {
        return Err(Error::Size);
    }
    Ok(Window {
        handle,
        pid,
        left: origin.x,
        top: origin.y,
        width,
        height,
    })
}

pub(crate) fn capture(window: &Window) -> Result<Frame, Error> {
    capture_for(window, &GAME_PROCESSES)
}

/// Other games can request a single frame, never a window for input.
pub(crate) fn game_frame(name: &str) -> Result<Frame, Error> {
    let names = &[name];
    capture_for(&foreground_for(names)?, names)
}

fn capture_for(window: &Window, names: &[&str]) -> Result<Frame, Error> {
    let mut frame = client_frame(window, names)?;
    // Leave the player identifier outside recognition.
    let rows = frame.pixels.chunks_exact_mut(frame.width * 4);
    for row in rows.skip(frame.height * 96 / 100) {
        row[frame.width * 3..].fill(0);
    }
    Ok(frame)
}

/// The disc action extends into the bottom band cropped by the other readers.
pub(crate) fn disc_frame(window: &Window) -> Result<Frame, Error> {
    client_frame(window, &[sync::process(Game::Zzz)])
}

fn client_frame(window: &Window, names: &[&str]) -> Result<Frame, Error> {
    if foreground_for(names)? != *window {
        return Err(Error::Changed);
    }
    let (width, height) = (window.width, window.height);
    let mut pixels = vec![0; (width * height * 4) as usize];
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            ..Default::default()
        },
        ..Default::default()
    };
    let (source_handle, x, y) = window.capture_source(names);
    // SAFETY: GetDC accepts the verified foreground window or null for the
    // screen. All three GDI handles are released on this thread below.
    let (source, copy, bitmap) = unsafe {
        let source = GetDC(source_handle);
        if source.is_null() {
            return Err(Error::Capture);
        }
        (
            source,
            CreateCompatibleDC(source),
            CreateCompatibleBitmap(source, width, height),
        )
    };
    let copied = if copy.is_null() || bitmap.is_null() {
        false
    } else {
        // SAFETY: the bitmap matches the client area. Restore the previous
        // object before reading into the exact top-down 32-bit buffer.
        unsafe {
            let old = SelectObject(copy, bitmap);
            let ok = BitBlt(copy, 0, 0, width, height, source, x, y, SRCCOPY);
            SelectObject(copy, old);
            ok != 0
                && GetDIBits(
                    copy,
                    bitmap,
                    0,
                    height as u32,
                    pixels.as_mut_ptr().cast(),
                    &mut info,
                    DIB_RGB_COLORS,
                ) == height
        }
    };
    // SAFETY: all non-null handles are owned here and no longer in use.
    unsafe {
        if !bitmap.is_null() {
            DeleteObject(bitmap);
        }
        if !copy.is_null() {
            DeleteDC(copy);
        }
        ReleaseDC(source_handle, source);
    }
    if !copied {
        return Err(Error::Capture);
    }
    if foreground_for(names)? != *window {
        return Err(Error::Changed);
    }
    Ok(Frame {
        pixels,
        width: width as usize,
        height: height as usize,
    })
}

pub(crate) fn survey_cursor() -> Result<(i32, i32), Error> {
    let mut point = POINT::default();
    // SAFETY: read only the cancellation and modifier keys and the current
    // pointer. A pressed modifier can change what selecting an item does.
    unsafe {
        if [
            VK_ESCAPE, VK_LBUTTON, VK_RBUTTON, VK_CONTROL, VK_SHIFT, VK_MENU,
        ]
        .into_iter()
        .any(|key| GetAsyncKeyState(i32::from(key)) < 0)
            || GetCursorPos(&mut point) == 0
        {
            return Err(Error::Changed);
        }
    }
    Ok((point.x, point.y))
}

pub(crate) fn click(window: &Window, position: (f32, f32)) -> Result<(), Error> {
    if foreground()? != *window {
        return Err(Error::Changed);
    }
    let point = POINT {
        x: window.left + (position.0 * window.width as f32).round() as i32,
        y: window.top + (position.1 * window.height as f32).round() as i32,
    };
    let mut actual = POINT::default();
    // SAFETY: the point came from a verified button or inventory tile. Stop if
    // the cursor, focus, covering window or mouse button disagrees.
    unsafe {
        if WindowFromPoint(point) != window.handle
            || GetAsyncKeyState(i32::from(VK_ESCAPE)) < 0
            || GetAsyncKeyState(i32::from(VK_LBUTTON)) < 0
            || SetCursorPos(point.x, point.y) == 0
            || GetCursorPos(&mut actual) == 0
            || actual.x != point.x
            || actual.y != point.y
            || GetForegroundWindow() != window.handle
            || WindowFromPoint(actual) != window.handle
        {
            return Err(Error::Changed);
        }
    }
    let clicks = [MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP].map(|flags| INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dwFlags: flags,
                ..Default::default()
            },
        },
    });
    // SAFETY: both structures are initialized mouse inputs and remain alive
    // throughout the call. A blocked click is never retried.
    if unsafe { SendInput(2, clicks.as_ptr(), size_of::<INPUT>() as i32) } != 2 {
        return Err(Error::Blocked);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_zenless_uses_the_signed_screen_origin_of_the_client() {
        let window = Window {
            handle: std::ptr::dangling_mut(),
            pid: 1,
            left: -1750,
            top: 86,
            width: 1600,
            height: 900,
        };
        let (handle, x, y) = window.capture_source(&[sync::process(Game::Zzz)]);
        assert!(handle.is_null());
        assert_eq!((x, y), (-1750, 86));
        for names in [&GAME_PROCESSES[..], &[sync::process(Game::Hsr)]] {
            assert_eq!(window.capture_source(names), (window.handle, 0, 0));
        }
    }
}
