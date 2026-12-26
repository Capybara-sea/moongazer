// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Read the translucent labels at a consistent size. Hard pixel doubling
//! can join strokes in small characters and obscure decimal points.

use std::ops::Range;

use super::{Frame, Line, artifacts};

fn sample(i: usize, input: usize, output: usize) -> (usize, usize, f32) {
    let pos = ((i as f32 + 0.5) * input as f32 / output as f32 - 0.5).max(0.0);
    let first = pos as usize;
    (first, (first + 1).min(input - 1), pos.fract())
}

fn resize(gray: &[u8], w: usize, h: usize, scale: f32) -> Frame {
    let width = ((w as f32 * scale * 1.1).round() as usize).min(4000);
    let height = (h as f32 * scale).round() as usize;
    let mut pixels = Vec::with_capacity(width * height * 4);
    let columns: Vec<_> = (0..width).map(|i| sample(i, w, width)).collect();
    for row in 0..height {
        let (top, bottom, dy) = sample(row, h, height);
        for &(left, right, dx) in &columns {
            let horizontal = |y| {
                let a = f32::from(gray[y * w + left]);
                let b = f32::from(gray[y * w + right]);
                a + dx * (b - a)
            };
            let a = horizontal(top);
            let value = (a + dy * (horizontal(bottom) - a)).round() as u8;
            pixels.extend_from_slice(&[value, value, value, 255]);
        }
    }
    Frame {
        pixels,
        width,
        height,
    }
}

pub(super) fn labels(
    frame: &Frame,
    english: bool,
    x: Range<usize>,
    y: Range<usize>,
    height: f32,
    contrast: impl Fn(u8, u8, u8) -> u8,
) -> Vec<Line> {
    let left = frame.width * x.start / 100;
    let top = frame.height * y.start / 100;
    let w = frame.width * x.end / 100 - left;
    let h = frame.height * y.end / 100 - top;
    let mut gray = Vec::with_capacity(w * h);
    for row in frame.pixels.chunks_exact(frame.width * 4).skip(top).take(h) {
        for &[b, g, r, _] in row.as_chunks::<4>().0.iter().skip(left).take(w) {
            gray.push(255 - contrast(r, g, b).saturating_mul(4));
        }
    }
    let crop = resize(&gray, w, h, height / frame.height as f32);
    let mut lines = artifacts::recognize(&crop, english).unwrap_or_default();
    for line in &mut lines {
        line.x = (left as f32 + line.x * w as f32) / frame.width as f32;
        line.y = (top as f32 + line.y * h as f32) / frame.height as f32;
    }
    lines
}

pub(super) fn detail(frame: &Frame, english: bool, bright: bool) -> Vec<Line> {
    // Dim rolls and highlighted rolls need different contrast. Preserve the
    // green set name against blue backgrounds even at the higher threshold.
    let height = if bright { 2160.0 } else { 1980.0 };
    labels(frame, english, 68..100, 13..50, height, |r, g, b| {
        let green = g.saturating_sub(r.max(b));
        let white = r.min(g).min(b);
        if bright {
            white.saturating_sub(188).max(green)
        } else {
            let light = if green > 40 { g } else { white };
            light.saturating_sub(130)
        }
    })
}

pub(super) fn wearer(frame: &Frame, english: bool) -> Vec<Line> {
    labels(frame, english, 74..99, 82..91, 2400.0, |r, g, b| {
        r.min(g).min(b).saturating_sub(150)
    })
}

pub(super) fn header(frame: &Frame, english: bool) -> Vec<Line> {
    labels(frame, english, 0..38, 0..13, 1980.0, |r, g, b| {
        r.min(g).min(b).saturating_sub(168)
    })
}
