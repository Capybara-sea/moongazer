// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The six sockets stay on screen while the player previews another disc.
//! Compare their artwork with the same catalog icons as the inventory list.

use crate::artifact_screen::Frame;

const SIDE: usize = 12;
const LEN: usize = SIDE * SIDE * 3;
const CENTRES: [(f32, f32); 6] = [
    (0.645, 0.296),
    (0.592, 0.5),
    (0.645, 0.704),
    (0.811, 0.704),
    (0.865, 0.5),
    (0.811, 0.296),
];

fn pixel(frame: &Frame, x: usize, y: usize) -> [u8; 3] {
    let at = (y * frame.width + x) * 4;
    let p = &frame.pixels[at..at + 3];
    [p[2], p[1], p[0]]
}

fn sample(frame: &Frame, cx: f32, cy: f32, radius: f32) -> [u8; LEN] {
    let mut rgb = [0; LEN];
    for (index, cell) in rgb.as_chunks_mut::<3>().0.iter_mut().enumerate() {
        let mut sums = [0_u32; 3];
        for dx in [0.2, 0.5, 0.8] {
            for dy in [0.2, 0.5, 0.8] {
                let x = cx + radius * (2.0 * ((index % SIDE) as f32 + dx) / SIDE as f32 - 1.0);
                let y = cy + radius * (2.0 * ((index / SIDE) as f32 + dy) / SIDE as f32 - 1.0);
                let color = pixel(frame, x as usize, y as usize);
                for (sum, channel) in sums.iter_mut().zip(color) {
                    *sum += u32::from(channel);
                }
            }
        }
        for (out, sum) in cell.iter_mut().zip(sums) {
            *out = (sum / 9) as u8;
        }
    }
    rgb
}

fn distance(reference: &[u8], sample: &[u8; LEN]) -> f32 {
    let mut difference = 0;
    let mut channels = 0;
    for i in 0..SIDE * SIDE {
        // The centre hub and the outer selection ring cover the artwork.
        let x = (i % SIDE) as i32 * 2 - 11;
        let y = (i / SIDE) as i32 * 2 - 11;
        if !(16..=124).contains(&(x * x + y * y)) {
            continue;
        }
        for channel in i * 3..i * 3 + 3 {
            difference += u32::from(reference[channel].abs_diff(sample[channel]));
            channels += 1;
        }
    }
    difference as f32 / channels as f32
}

fn identify(samples: &[[u8; LEN]], icons: &[Vec<u8>]) -> Option<usize> {
    let mut best = (f32::INFINITY, None);
    let mut runner_up = f32::INFINITY;
    for (id, icon) in icons.iter().enumerate().filter(|(_, v)| v.len() == LEN) {
        let score = samples
            .iter()
            .map(|s| distance(icon, s))
            .fold(f32::INFINITY, f32::min);
        if score < best.0 {
            runner_up = best.0;
            best = (score, Some(id));
        } else {
            runner_up = runner_up.min(score);
        }
    }
    (best.0 < 40.0 && runner_up > best.0 * 1.18 + 3.0)
        .then_some(best.1)
        .flatten()
}

fn highlighted(frame: &Frame, cx: f32, cy: f32) -> bool {
    // The pulse varies between yellow and lime. The level badge covers the bottom arc.
    let radius = frame.height as f32 * 0.086;
    (0..24)
        .filter(|i| {
            let (dy, dx) = (*i as f32 * std::f32::consts::TAU / 24.0).sin_cos();
            let [r, g, b] = pixel(
                frame,
                (cx + dx * radius) as usize,
                (cy + dy * radius) as usize,
            );
            r > 90 && g > 120 && b < 80
        })
        .count()
        >= 13
}

pub(super) fn read(frame: &Frame, icons: &[Vec<u8>]) -> ([Option<usize>; 6], Option<u8>) {
    let mut slots = [None; 6];
    let mut active = Vec::new();
    let h = frame.height as f32;
    if !(1.70..=1.85).contains(&(frame.width as f32 / h)) {
        return (slots, None);
    }
    for (index, (x, y)) in CENTRES.iter().enumerate() {
        let (cx, cy) = (x * frame.width as f32, y * h);
        if highlighted(frame, cx, cy) {
            active.push(index as u8 + 1);
        }
        if !icons.is_empty() {
            let samples = [0.061, 0.066, 0.071].map(|scale| sample(frame, cx, cy, scale * h));
            slots[index] = identify(&samples, icons);
        }
    }
    (
        slots,
        if let [slot] = active[..] {
            Some(slot)
        } else {
            None
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_near_tie_or_a_poor_match_is_unknown() {
        let samples = [[110; LEN]];
        assert_eq!(
            identify(&samples, &[vec![80; LEN], vec![110; LEN]]),
            Some(1)
        );
        assert_eq!(identify(&samples, &[vec![111; LEN], vec![110; LEN]]), None);
        assert_eq!(identify(&samples, &[vec![0; LEN], vec![]]), None);
    }

    #[test]
    fn the_right_middle_socket_is_slot_five() {
        let mut frame = Frame {
            width: 800,
            height: 450,
            pixels: vec![0; 800 * 450 * 4],
        };
        for y in 180..270 {
            for x in 650..735 {
                let at = (y * 800 + x) * 4;
                frame.pixels[at..at + 4].copy_from_slice(&[0, 180, 160, 255]);
            }
        }
        assert_eq!(read(&frame, &[]).1, Some(5));
    }
}
