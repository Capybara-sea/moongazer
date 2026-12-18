// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! What the game shows, read off a few of its pixels: whether the bag is open,
//! and covered by a dialog, whether on its artifacts with "show 5-star
//! artifacts in order of acquisition" on (which allows no filter), and where
//! the scrollbar's thumb is. The colours and places are read off the game at
//! 1920 × 1080.

use super::layout::Bar;
use crate::win::screen::Frame;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Screen {
    /// The bag is open, on any tab.
    pub bag: bool,
    /// A dialog dims the bag.
    pub covered: bool,
    pub artifacts: bool,
    pub in_order: bool,
    /// The thumb's top and bottom, as fractions of the height.
    pub thumb: Option<(f64, f64)>,
}

/// How far each channel may be from the colour read off the game. A dialog
/// over the bag dims it by some 25.
const TOLERANCE: u32 = 16;
/// Tighter for the bag's own marks: another page's icon is some 10 off.
const BAG_TOLERANCE: u32 = 8;

struct Mark {
    at: (f64, f64),
    color: u32,
}

const fn mark(x: f64, y: f64, color: u32) -> Mark {
    Mark {
        at: (x / 1920.0, y / 1080.0),
        color,
    }
}

/// The bag's icon at its top left and its close button at the top right.
const BAG: [Mark; 4] = [
    mark(76.0, 47.0, 0xCA_B388),
    mark(60.0, 40.0, 0xC9_B388),
    mark(1822.0, 47.0, 0xEC_E5D8),
    mark(1864.0, 47.0, 0xEF_E7D7),
];

/// The same under a dialog.
const COVERED: [Mark; 4] = [
    mark(76.0, 47.0, 0xB3_9F79),
    mark(60.0, 40.0, 0xB2_9F79),
    mark(1822.0, 47.0, 0xD1_CBC0),
    mark(1864.0, 47.0, 0xD4_CDBF),
];

/// The bag's icon, the artifact tab's light disc and the line under it.
const ARTIFACT_TAB: [Mark; 4] = [
    mark(76.0, 47.0, 0xCA_B388),
    mark(645.0, 47.0, 0xEC_E5D8),
    mark(700.0, 47.0, 0xEC_E5D8),
    mark(672.0, 92.0, 0xD3_BC8E),
];

/// The switch's light knob at its right, and its track gold at the left.
/// Off, the knob is at the left and the right is dark.
const IN_ORDER: [Mark; 4] = [
    mark(1256.0, 147.0, 0xFF_F7DD),
    mark(1260.0, 137.0, 0xFF_F9DE),
    mark(1260.0, 145.0, 0xFF_F6DD),
    mark(1210.0, 137.0, 0xD3_BC8E),
];

/// How much brighter the thumb is than the bar beside it.
const THUMB_CONTRAST: f64 = 40.0;
/// From the bar's middle to beside the thumb, at 1080 high.
const BESIDE: f64 = 6.0;
/// The lengths a thumb can have at 1080 high: it is some 30.
const THUMB_LENGTH: (f64, f64) = (20.0, 60.0);

pub fn read(frame: &Frame, bar: &Bar) -> Screen {
    let shows = |marks: &[Mark], tolerance: u32| {
        marks.iter().all(|mark| {
            pixel(frame, mark.at).is_some_and(|color| near(color, mark.color, tolerance))
        })
    };
    let bag = shows(&BAG, BAG_TOLERANCE);
    Screen {
        bag,
        covered: shows(&COVERED, BAG_TOLERANCE),
        artifacts: bag && shows(&ARTIFACT_TAB, TOLERANCE),
        in_order: shows(&IN_ORDER, TOLERANCE),
        thumb: thumb(frame, bar),
    }
}

/// The colours at the marks, for the log when the screen is not the one
/// expected.
pub fn seen(frame: &Frame) -> String {
    BAG.iter()
        .chain(&ARTIFACT_TAB)
        .chain(&IN_ORDER)
        .map(|mark| pixel(frame, mark.at).map_or_else(|| "-".to_owned(), |c| format!("{c:06X}")))
        .collect::<Vec<_>>()
        .join(" ")
}

#[expect(
    clippy::cast_possible_truncation,
    reason = "a point inside the frame, a few thousand pixels at most"
)]
fn pixel(frame: &Frame, (x, y): (f64, f64)) -> Option<u32> {
    let x = (x * f64::from(frame.width)).round() as i32;
    let y = (y * f64::from(frame.height)).round() as i32;
    at(frame, x, y)
}

fn at(frame: &Frame, x: i32, y: i32) -> Option<u32> {
    if !(0..frame.width).contains(&x) || !(0..frame.height).contains(&y) {
        return None;
    }
    let index = usize::try_from(y * frame.width + x).ok()?;
    frame.pixels.get(index).copied()
}

fn near(a: u32, b: u32, tolerance: u32) -> bool {
    [0, 8, 16].iter().all(|shift| {
        let (a, b) = ((a >> shift) & 0xFF, (b >> shift) & 0xFF);
        a.abs_diff(b) <= tolerance
    })
}

fn luminance(color: u32) -> f64 {
    let channel = |shift: u32| f64::from((color >> shift) & 0xFF);
    0.3 * channel(16) + 0.59 * channel(8) + 0.11 * channel(0)
}

/// The longest run down the bar that is brighter than either side of it,
/// when it is as long as a thumb.
#[expect(
    clippy::cast_possible_truncation,
    reason = "points inside the frame, a few thousand pixels at most"
)]
fn thumb(frame: &Frame, bar: &Bar) -> Option<(f64, f64)> {
    let height = f64::from(frame.height);
    let scale = height / 1080.0;
    let x = (bar.x * f64::from(frame.width)).round() as i32;
    let beside = ((BESIDE * scale).round() as i32).max(1);
    let from = ((bar.top - 0.01) * height).round() as i32;
    let to = ((bar.bottom + 0.01) * height).round() as i32;
    let lit = |y: i32| {
        let side = |x: i32| at(frame, x, y).map_or(f64::MAX, luminance);
        at(frame, x, y).is_some_and(|middle| {
            luminance(middle) >= side(x - beside).max(side(x + beside)) + THUMB_CONTRAST
        })
    };
    let mut best: Option<(i32, i32)> = None;
    let mut start = None;
    for y in from..=to + 1 {
        match (lit(y) && y <= to, start) {
            (true, None) => start = Some(y),
            (false, Some(first)) => {
                if best.is_none_or(|(top, bottom)| y - first > bottom - top + 1) {
                    best = Some((first, y - 1));
                }
                start = None;
            }
            _ => {}
        }
    }
    let (top, bottom) = best?;
    let length = f64::from(bottom - top + 1) / scale;
    (THUMB_LENGTH.0..=THUMB_LENGTH.1)
        .contains(&length)
        .then(|| (f64::from(top) / height, f64::from(bottom) / height))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ingame::layout::Bag;

    const DARK: u32 = 0x35_3D4F;

    fn frame(width: i32, height: i32) -> Frame {
        Frame {
            width,
            height,
            pixels: vec![DARK; usize::try_from(width * height).unwrap()],
        }
    }

    fn paint(frame: &mut Frame, x: i32, y: i32, color: u32) {
        let index = usize::try_from(y * frame.width + x).unwrap();
        frame.pixels[index] = color;
    }

    /// Paints each mark as a small square, as the game draws it.
    fn paint_marks(frame: &mut Frame, marks: &[Mark]) {
        for mark in marks {
            #[expect(clippy::cast_possible_truncation, reason = "a test frame")]
            let (x, y) = (
                (mark.at.0 * f64::from(frame.width)).round() as i32,
                (mark.at.1 * f64::from(frame.height)).round() as i32,
            );
            for dy in -2..=2 {
                for dx in -2..=2 {
                    paint(frame, x + dx, y + dy, mark.color);
                }
            }
        }
    }

    fn paint_thumb(frame: &mut Frame, x: i32, rows: std::ops::RangeInclusive<i32>) {
        for y in rows {
            for dx in -2..=2 {
                paint(frame, x + dx, y, 0xBC_B8B3);
            }
        }
    }

    #[test]
    fn the_artifacts_in_order_and_the_thumb_are_read() {
        let mut shown = frame(1920, 1080);
        paint_marks(&mut shown, &BAG);
        paint_marks(&mut shown, &ARTIFACT_TAB);
        paint_marks(&mut shown, &IN_ORDER);
        paint_thumb(&mut shown, 1288, 400..=429);
        let screen = read(&shown, &Bag::SIXTEEN_NINE.bar);
        assert!(screen.bag && !screen.covered && screen.artifacts && screen.in_order);
        let (top, bottom) = screen.thumb.unwrap();
        assert!((top * 1080.0 - 400.0).abs() < 0.5 && (bottom * 1080.0 - 429.0).abs() < 0.5);
    }

    #[test]
    fn another_tab_or_the_order_off_is_told() {
        let mut shown = frame(1920, 1080);
        paint_marks(&mut shown, &BAG);
        paint_marks(&mut shown, &ARTIFACT_TAB[1..3]);
        let screen = read(&shown, &Bag::SIXTEEN_NINE.bar);
        assert!(screen.bag && !screen.artifacts && !screen.in_order);
        assert_eq!(screen.thumb, None);
    }

    #[test]
    fn a_dimmed_bag_is_not_taken_for_the_bag() {
        let mut shown = frame(1920, 1080);
        paint_marks(&mut shown, &BAG);
        paint_marks(&mut shown, &ARTIFACT_TAB);
        for pixel in &mut shown.pixels {
            *pixel -= 0x19_1919;
        }
        let screen = read(&shown, &Bag::SIXTEEN_NINE.bar);
        assert!(!screen.bag && !screen.artifacts);
        let mut covered = frame(1920, 1080);
        paint_marks(&mut covered, &COVERED);
        let screen = read(&covered, &Bag::SIXTEEN_NINE.bar);
        assert!(screen.covered && !screen.bag);
    }

    #[test]
    fn a_smaller_window_is_read_at_its_scale() {
        let mut shown = frame(1280, 720);
        paint_marks(&mut shown, &BAG);
        paint_marks(&mut shown, &ARTIFACT_TAB);
        paint_marks(&mut shown, &IN_ORDER);
        // 179 to 208 at 1080 high.
        paint_thumb(&mut shown, 859, 119..=138);
        let screen = read(&shown, &Bag::SIXTEEN_NINE.bar);
        assert!(screen.artifacts && screen.in_order);
        assert!((screen.thumb.unwrap().0 - Bag::SIXTEEN_NINE.bar.top).abs() < 0.002);
    }
}
