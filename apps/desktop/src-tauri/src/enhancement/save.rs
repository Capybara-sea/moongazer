// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! A separate, non-activating button keeps the entire list click-through.

use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine as _, prelude::BASE64_STANDARD};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

use super::{Bounds, CARD};
use crate::artifact_screen::Error;
use crate::win::artifacts;

pub(super) const LABEL: &str = "enhancement-save";

pub(super) fn placement(game: Bounds, tracking: bool) -> Bounds {
    // Match the card's asymmetric margins and max-width in enhancement.tsx.
    // Its footer follows the bottom edge even when the equipment table disappears.
    let (w, h) = (f64::from(game.width), f64::from(game.height));
    let left = (0.58 * h).min(0.42 * w);
    let right = w - (0.44 * h).min(0.32 * w);
    let mut card = (0.40 * w).min(0.72 * h);
    if !tracking {
        card = card.min(right - left);
    }
    let edge = if tracking {
        0.56 * w
    } else {
        (left + right + card) / 2.0
    };
    let height = (0.031 * card).round().max(20.0) as u32;
    let width = height * 33 / 10;
    Bounds {
        x: game.x + (edge - 0.019 * card).round() as i32 - width as i32,
        y: game.y + (0.92 * h - 0.01 * card).round() as i32 - height as i32,
        width,
        height,
    }
}

#[tauri::command]
pub fn request_artifact_png(window: WebviewWindow) -> Result<(), Error> {
    if window.label() != LABEL
        || !CARD
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .as_ref()
            .is_some_and(super::Card::show_save)
    {
        return Err(Error::Blocked);
    }
    artifacts::foreground()?;
    window
        .emit_to("main", "artifact-png-requested", ())
        .map_err(|_| Error::Capture)
}

fn directory(app: &AppHandle) -> Result<PathBuf, Error> {
    #[cfg(debug_assertions)]
    if app.config().identifier.ends_with(".dev") {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(3)
            .ok_or(Error::Capture)?;
        return Ok(root.join(".temp"));
    }
    Ok(app
        .path()
        .picture_dir()
        .map_err(|_| Error::Capture)?
        .join("Moongazer"))
}

fn create_png(dir: &Path, stamp: u128) -> std::io::Result<(PathBuf, std::fs::File)> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join(format!("moongazer-artifacts-{stamp}.png"));
    let file = std::fs::File::create_new(&path)?;
    Ok((path, file))
}

fn write_png(
    dir: &Path,
    fallback: Option<&Path>,
    png: &str,
    stamp: u128,
) -> Result<PathBuf, Error> {
    let bytes = BASE64_STANDARD.decode(png).map_err(|_| Error::Capture)?;
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(Error::Capture);
    }
    // Windows Controlled Folder Access can report a protected Pictures
    // directory as missing. Keep an existing file and never retry a write.
    let (path, mut file) = match create_png(dir, stamp) {
        Ok(target) => target,
        Err(error)
            if !dir.is_dir()
                || matches!(
                    error.kind(),
                    ErrorKind::PermissionDenied | ErrorKind::NotFound
                ) =>
        {
            create_png(fallback.ok_or(Error::Capture)?, stamp).map_err(|_| Error::Capture)?
        }
        Err(_) => return Err(Error::Capture),
    };
    file.write_all(&bytes).map_err(|_| Error::Capture)?;
    Ok(path)
}

#[tauri::command]
pub async fn save_artifact_png(
    app: AppHandle,
    window: WebviewWindow,
    png: String,
) -> Result<String, Error> {
    if window.label() != "main" {
        return Err(Error::Blocked);
    }
    let dir = directory(&app)?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| Error::Capture)?
        .as_millis();
    let fallback = app
        .path()
        .download_dir()
        .ok()
        .map(|dir| dir.join("Moongazer"));
    let path = write_png(&dir, fallback.as_deref(), &png, stamp)?;
    tracing::info!(bytes = png.len(), "artifact image saved");
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn button_fits_the_card_footer_on_any_display() {
        // Right edge and bottom measured from the game client, in physical pixels.
        for (w, h, right, bottom) in [
            (800, 450, 592, 414),
            (1280, 960, 870, 883),
            (1440, 900, 1044, 828),
            (1920, 1080, 1420, 994),
            (2560, 1440, 1893, 1325),
            (3440, 1440, 2339, 1325),
            (3840, 2160, 2839, 1987),
        ] {
            let game = super::super::placement((-w, -100, w, h));
            let button = placement(game, false);
            let x = button.x - game.x;
            let y = button.y - game.y;
            let inset = right - x - button.width as i32;
            assert!((4..=30).contains(&inset));
            assert!(x >= right - (w * 56 / 1000).max(90));
            assert!(y >= bottom - (w * 19 / 1000).max(28));
            assert!(y + (button.height as i32) < bottom);
            assert!(button.height >= 20);
            let tracking = placement(game, true);
            let edge = tracking.x - game.x + tracking.width as i32;
            assert!((w * 54 / 100..w * 56 / 100).contains(&edge));
        }
    }

    #[test]
    fn writes_only_a_new_png_and_never_overwrites_an_existing_file() -> anyhow::Result<()> {
        let dir = tempfile::tempdir()?;
        let pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        assert!(write_png(dir.path(), None, "invalid", 1).is_err());
        assert!(write_png(dir.path(), None, "YQ==", 1).is_err());
        assert_eq!(dir.path().read_dir()?.count(), 0);
        let path = write_png(dir.path(), None, pixel, 1).expect("synthetic image");
        assert!(path.ends_with("moongazer-artifacts-1.png"));
        assert!(std::fs::metadata(&path)?.len() > 8);
        let fallback = dir.path().join("other");
        assert!(write_png(dir.path(), Some(&fallback), pixel, 1).is_err());
        assert!(!fallback.exists());
        // A file in place of the Pictures directory makes it unavailable.
        let saved = write_png(&path, Some(&fallback), pixel, 2).expect("alternate location");
        assert!(saved.starts_with(&fallback));
        assert_eq!(std::fs::read(&path)?, std::fs::read(&saved)?);
        Ok(())
    }
}
