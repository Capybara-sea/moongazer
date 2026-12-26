// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Re-read short text from the same frame when Windows OCR omits part of a disc.

use super::{Frame, Line, artifacts, clean};

pub(super) const ROWS: [f32; 5] = [0.272, 0.36, 0.408, 0.456, 0.504];

// The red channel preserves both gold and white labels. Stack the five bands
// without the intervening section headers or right-aligned stat values.
pub(super) fn labels(frame: &Frame, names: &[String]) -> Vec<Line> {
    let left = frame.width * 324 / 1000;
    let width = (frame.width * 42 / 100 - left) * 2;
    let band = frame.height * 43 / 1000;
    let height = band * 2 * ROWS.len();
    let mut pixels = Vec::with_capacity(width * height * 4);
    for y in ROWS {
        let top = (y * frame.height as f32) as usize - band / 2;
        for row in top..top + band {
            let start = pixels.len();
            let at = (row * frame.width + left) * 4;
            for pixel in frame.pixels[at..at + width * 2].as_chunks::<4>().0 {
                let v = 255 - pixel[2];
                pixels.extend_from_slice(&[v, v, v, 255, v, v, v, 255]);
            }
            pixels.extend_from_within(start..start + width * 4);
        }
    }
    let crop = Frame {
        pixels,
        width,
        height,
    };
    let Ok(lines) = artifacts::recognize(&crop, false) else {
        return Vec::new();
    };
    label_lines(lines, names)
}

fn label_lines(lines: Vec<Line>, names: &[String]) -> Vec<Line> {
    lines
        .into_iter()
        .filter_map(|line| {
            let position = line.y * ROWS.len() as f32;
            if (position.fract() - 0.5).abs() > 0.3 {
                return None;
            }
            let text = clean(&line.text);
            let name = text.split_once('+').map_or(text.as_str(), |(name, _)| name);
            if name.is_empty() || !names.iter().any(|s| clean(s) == name) {
                return None;
            }
            Some(Line {
                text: name.to_owned(),
                x: 0.36,
                y: *ROWS.get(position as usize)?,
            })
        })
        .collect()
}

pub(super) fn button(frame: &Frame, english: bool) -> Option<Line> {
    if english {
        return row(frame, true, 0.771, 0.953, 0.104);
    }
    // Straighten the italic two-character action. The longer button to the
    // left contains the same word but applies to all six discs.
    let left = frame.width * 751 / 1000;
    let top = frame.height * 932 / 1000;
    let w = frame.width * 791 / 1000 - left;
    let h = frame.height * 973 / 1000 - top;
    let scale = if frame.height < 950 { 2 } else { 1 };
    let width = 3 * w * scale;
    let height = h * scale;
    let mut pixels = Vec::with_capacity(width * height * 4);
    for r in 0..height {
        let y = r / scale;
        let x = left + (h - y) / 6 - h / 12;
        let at = (top + y) * frame.width + x;
        for c in 0..width {
            let v = 255 - frame.pixels[(at + c / scale % w) * 4 + 2];
            pixels.extend_from_slice(&[v, v, v, 255]);
        }
    }
    repeated(
        Frame {
            width,
            height,
            pixels,
        },
        false,
        0.771,
        0.953,
    )
}

pub(super) fn row(frame: &Frame, english: bool, x: f32, y: f32, w: f32) -> Option<Line> {
    let left = ((x - w * 0.5) * frame.width as f32) as usize;
    let top = ((y - 0.018) * frame.height as f32) as usize;
    let end = left + (w * frame.width as f32) as usize;
    let bottom = top + (0.036 * frame.height as f32) as usize;
    if end > frame.width || bottom > frame.height {
        return None;
    }
    let mut first = end;
    let mut last = left;
    for row in top..bottom {
        let at = row * frame.width;
        for col in left..end {
            if frame.pixels[(at + col) * 4 + 1] > 155 {
                first = first.min(col);
                last = last.max(col + 1);
            }
        }
    }
    let ink = last.checked_sub(first)?;
    if ink < 3 {
        return None;
    }
    let scale = if frame.height < 950 { 2 } else { 1 };
    let height = (bottom - top) * scale;
    let gap = (height / 6).max(3);
    let width = 3 * (ink * scale + gap) + gap;
    let mut pixels = vec![255; 4 * width * height];
    for r in 0..height {
        for c in 0..ink * scale {
            let px = ((top + r / scale) * frame.width + first + c / scale) * 4;
            let gray = 255 - frame.pixels[px + 1].saturating_sub(85).saturating_mul(2);
            for copy in 0..3 {
                let at = (r * width + gap + copy * (ink * scale + gap) + c) * 4;
                pixels[at..at + 3].fill(gray);
            }
        }
    }
    repeated(
        Frame {
            width,
            height,
            pixels,
        },
        english,
        x,
        y,
    )
}

fn repeated(crop: Frame, english: bool, x: f32, y: f32) -> Option<Line> {
    let mut lines = artifacts::recognize(&crop, english).ok()?;
    lines.sort_by(|a, b| a.x.total_cmp(&b.x));
    let text = clean(&lines.into_iter().map(|l| l.text).collect::<String>());
    Some(Line {
        text: clean(agreed(&text)?),
        x,
        y,
    })
}

fn agreed(text: &str) -> Option<&str> {
    let word = text.get(..text.len() / 3)?;
    (!word.is_empty() && word.repeat(3) == text).then_some(word)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_three_identical_copies_confirm_the_button() {
        assert_eq!(
            agreed("\u{5378}\u{4e0b}\u{5378}\u{4e0b}\u{5378}\u{4e0b}"),
            Some("\u{5378}\u{4e0b}")
        );
        assert_eq!(
            agreed("\u{88c5}\u{5907}\u{88c5}\u{5907}\u{88c5}\u{5907}"),
            Some("\u{88c5}\u{5907}")
        );
        assert_eq!(
            agreed("\u{5378}\u{4e0b}\u{88c5}\u{5907}\u{5378}\u{4e0b}"),
            None
        );
        assert_eq!(agreed("\u{5378}\u{4e0b}\u{5378}\u{4e0b}"), None);
        assert_eq!(agreed(""), None);
    }

    #[test]
    fn restored_labels_must_be_known_and_centered_in_their_original_row() {
        let line = |y, text: &str| Line {
            x: 0.4,
            y,
            text: text.into(),
        };
        let lines = vec![
            line(0.3, "\u{66b4}\u{51fb}\u{7387} +2"),
            line(0.4, "\u{66b4}\u{51fb}\u{7387}"),
            line(0.9, "\u{672a}\u{77e5}"),
        ];
        let labels = label_lines(lines, &["\u{66b4}\u{51fb}\u{7387}".into()]);
        assert_eq!(labels.len(), 1);
        assert_eq!(labels[0].text, "\u{66b4}\u{51fb}\u{7387}");
        assert_eq!(labels[0].y, ROWS[1]);
    }
}
