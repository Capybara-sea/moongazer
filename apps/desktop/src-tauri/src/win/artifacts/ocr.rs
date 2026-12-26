// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use windows::Globalization::Language;
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::{OcrEngine, OcrResult};
use windows::Storage::Streams::DataWriter;
use windows::core::HSTRING;

use crate::artifact_screen::{Frame, Line, clean};

fn recognize_frame(engine: &OcrEngine, frame: &Frame) -> windows::core::Result<OcrResult> {
    let writer = DataWriter::new()?;
    writer.WriteBytes(&frame.pixels)?;
    let bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
        &writer.DetachBuffer()?,
        BitmapPixelFormat::Bgra8,
        frame.width as i32,
        frame.height as i32,
        BitmapAlphaMode::Ignore,
    )?;
    engine.RecognizeAsync(&bitmap)?.join()
}

// Windows OCR can omit a short label such as HP on a line of its own.
// Read the original pixels immediately above the number alongside the number.
// Neither the expected name nor the expected value enters this second image.
fn pair_stat(frame: &Frame, left: usize, top: usize, right: usize, h: usize) -> Option<Frame> {
    if !(8..=160).contains(&h) || right <= left {
        return None;
    }
    let pad = h / 2;
    let label = 3 * h;
    let digits = right - left + 2 * pad;
    let x = left.checked_sub(pad)?;
    let y = top.checked_sub(pad)?;
    if y < label || y + 2 * h > frame.height || x + digits.max(label) > frame.width {
        return None;
    }
    let width = label + digits + 2 * pad;
    let height = label + 2 * pad;
    let bg = (y * frame.width + x) * 4;
    let mut pixels = frame.pixels[bg..bg + 4].repeat(width * height);
    for row in 0..label {
        let src = ((y - label + row) * frame.width + x) * 4;
        let dst = ((pad + row) * width + pad) * 4;
        pixels[dst..dst + label * 4].copy_from_slice(&frame.pixels[src..src + label * 4]);
        if row >= h {
            let src = ((y + row - h) * frame.width + x) * 4;
            let dst = dst + label * 4;
            pixels[dst..dst + digits * 4].copy_from_slice(&frame.pixels[src..src + digits * 4]);
        }
    }
    Some(Frame {
        pixels,
        width,
        height,
    })
}

fn short_stat(name: &str) -> bool {
    matches!(name, "hp" | "atk" | "def")
}

fn paired_text(value: &str, read: &str) -> Option<String> {
    let number = clean(value);
    let combined = clean(read);
    let name = combined.strip_suffix(&number)?;
    if number.is_empty() || !short_stat(name) {
        return None;
    }
    Some(combined)
}

// A short fragment (often just "Rate") can survive a full-screen read.
// Enlarge this same row independently, without inserting expected values.
fn stat_band(frame: &Frame, top: usize, bottom: usize) -> Option<Frame> {
    let h = bottom.checked_sub(top)?;
    if !(8..=100).contains(&h) || bottom > frame.height {
        return None;
    }
    let y = top.checked_sub(h / 2)?;
    let end = (bottom + h / 2).min(frame.height);
    let x = frame.width * 66 / 100;
    let width = (frame.width - x) * 2;
    if width > 4000 {
        return None;
    }
    let height = (end - y) * 2;
    let mut pixels = Vec::with_capacity(width * height * 4);
    for row in y..end {
        let start = pixels.len();
        let left = (row * frame.width + x) * 4;
        for px in frame.pixels[left..left + width * 2].as_chunks::<4>().0 {
            let ink = 255
                - px[0]
                    .min(px[1])
                    .min(px[2])
                    .saturating_sub(120)
                    .saturating_mul(3);
            pixels.extend_from_slice(&[ink, ink, ink, 255, ink, ink, ink, 255]);
        }
        pixels.extend_from_within(start..start + width * 4);
    }
    Some(Frame {
        pixels,
        width,
        height,
    })
}

fn incomplete_stat(text: &str) -> bool {
    matches!(
        text,
        "rate" | "crit" | "dmg" | "critrate" | "critdmg" | "recharge" | "energyrecharge"
    ) || text
        .split_once('+')
        .is_some_and(|(_, v)| v.contains('.') && !v.ends_with('%'))
}

fn restored_stat(partial: &str, read: &str) -> Option<String> {
    let full = clean(read);
    let (name, value) = full.split_once('+')?;
    if !matches!(
        name,
        "critrate" | "critdmg" | "energyrecharge" | "atk" | "def" | "hp"
    ) {
        return None;
    }
    let number = value.strip_suffix('%')?;
    let (whole, tenth) = number.split_once('.')?;
    if !(1..=2).contains(&whole.len())
        || tenth.len() != 1
        || !whole
            .bytes()
            .chain(tenth.bytes())
            .all(|c| c.is_ascii_digit())
    {
        return None;
    }
    let agrees = if let Some((label, old)) = partial.split_once('+') {
        label == name && (old == number || old.strip_suffix("0/'0") == Some(number))
    } else {
        !partial.is_empty() && (name.starts_with(partial) || name.ends_with(partial))
    };
    agrees.then_some(full)
}

pub(crate) fn recognize(frame: &Frame, english: bool) -> windows::core::Result<Vec<Line>> {
    let locale = if english { "en-US" } else { "zh-CN" };
    let engine =
        OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from(locale))?)?;
    let result = recognize_frame(&engine, frame)?;
    let mut lines: Vec<Line> = Vec::new();
    for line in result.Lines()? {
        let (mut left, mut top, mut right, mut bottom) = (f32::MAX, f32::MAX, 0_f32, 0_f32);
        for word in line.Words()? {
            let rect = word.BoundingRect()?;
            left = left.min(rect.X);
            top = top.min(rect.Y);
            right = right.max(rect.X + rect.Width);
            bottom = bottom.max(rect.Y + rect.Height);
        }
        if right > left && bottom > top {
            let x = (left + right) * 0.5 / frame.width as f32;
            let y = (top + bottom) * 0.5 / frame.height as f32;
            let mut text = line.Text()?.to_string();
            if english
                && x >= 0.55
                && y < 0.55
                && text.starts_with(|c: char| c.is_ascii_digit())
                && !lines
                    .iter()
                    .rev()
                    .find(|line| line.x >= 0.55)
                    .is_some_and(|line| short_stat(&clean(&line.text)))
                && let Some(crop) = pair_stat(
                    frame,
                    left as usize,
                    top as usize,
                    right as usize,
                    (bottom - top) as usize,
                )
                && let Ok(second) = recognize_frame(&engine, &crop)
                && let Ok(read) = second.Text()
                && let Some(full) = paired_text(&text, &read.to_string())
            {
                text = full;
            }
            if english
                && x > 0.64
                && (0.15..0.8).contains(&y)
                && incomplete_stat(&clean(&text))
                && let Some(crop) = stat_band(frame, top as usize, bottom as usize)
                && let Ok(second) = recognize_frame(&engine, &crop)
                && let Ok(read) = second.Text()
                && let Some(full) = restored_stat(&clean(&text), &read.to_string())
            {
                text = full;
            }
            lines.push(Line { text, x, y });
        }
    }
    Ok(lines)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn second_read_must_recover_a_label_and_repeat_the_same_number() {
        assert!(paired_text("4,780", "HP 4,780").is_some());
        assert!(paired_text("46.6%", "ATK 46.6%").is_some());
        assert!(paired_text("4,780", "HP 4,789").is_none());
        assert!(paired_text("4,780", "4,780").is_none());
        assert!(paired_text("4,780", "HP +4,780").is_none());
        assert!(paired_text("4,780", "DEF HP 4,780").is_none());
    }

    #[test]
    fn a_second_stat_read_must_repeat_the_visible_fragment_and_numeric_part() {
        for fragment in ["rate", "critrate", "critrate+7.40/'0", "critrate+7.4"] {
            assert!(incomplete_stat(fragment));
            assert!(restored_stat(fragment, "CRIT Rate +7.4%").is_some());
        }
        assert!(!incomplete_stat("critrate+7.4%"));
        for (fragment, read) in [
            ("rate", "CRIT DMG +7.4%"),
            ("critrate+7.0", "CRIT Rate +7.4%"),
            ("critrate+7.40/1", "CRIT Rate +7.4%"),
            ("rate", "CRIT Rate +7.4"),
            ("rate", "CRIT Rate +7.4% ATK +18"),
            ("rate", "CRIT Rate +7.40%"),
        ] {
            assert!(restored_stat(fragment, read).is_none());
        }
    }

    #[test]
    fn label_and_number_must_fit_in_the_same_frame() {
        let frame = Frame {
            pixels: vec![0; 240 * 160 * 4],
            width: 240,
            height: 160,
        };
        assert!(stat_band(&frame, 60, 80).is_some());
        assert!(stat_band(&frame, 1, 20).is_none());
        assert!(stat_band(&frame, 140, 181).is_none());
        assert!(stat_band(&frame, 120, 110).is_none());
        assert!(pair_stat(&frame, 110, 90, 160, 24).is_some());
        assert!(pair_stat(&frame, 110, 124, 160, 24).is_some());
        for (x, y, right, h) in [
            (8, 90, 160, 24),
            (110, 30, 160, 24),
            (110, 125, 160, 24),
            (210, 90, 220, 24),
            (110, 90, 236, 24),
            (110, 90, 160, 0),
        ] {
            assert!(pair_stat(&frame, x, y, right, h).is_none());
        }
    }
}
