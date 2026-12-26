// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The optional preview uses the very frame that supplied the OCR result.
//! The caller cannot choose the source window, crop bounds or a file path.

use base64::{Engine as _, prelude::BASE64_STANDARD};
use serde::Serialize;

use super::Frame;

#[derive(Serialize)]
pub(super) struct Preview {
    pub(super) width: usize,
    pub(super) height: usize,
    pub(super) bounds: [f32; 4],
    pub(super) rgba: String,
}

pub(super) fn list(frame: &Frame) -> Preview {
    // Use the scanner's search area even when it found no individual tiles.
    // Exclude the character header, right detail panel and bottom bar.
    let top = frame.height / 12;
    let bottom = frame.height * 91 / 100;
    let right = frame.width * 44 / 100;
    let stride = right.max(bottom - top).div_ceil(1100);
    sample(frame, top, bottom, right, stride)
}

pub(super) fn client(frame: &Frame) -> Preview {
    // The foreground capture already masks the identifier. Bound the size of
    // the uncompressed pixel buffer sent to the preview on very large screens.
    let stride = frame.width.div_ceil(3840).max(frame.height.div_ceil(2160));
    sample(frame, 0, frame.height, frame.width, stride)
}

fn sample(frame: &Frame, top: usize, bottom: usize, right: usize, stride: usize) -> Preview {
    let width = right.div_ceil(stride);
    let height = (bottom - top).div_ceil(stride);
    let mut rgba = Vec::with_capacity(width * height * 4);
    for y in (top..bottom).step_by(stride) {
        let offset = y * frame.width * 4;
        let row = &frame.pixels[offset..offset + right * 4];
        for &[b, g, r, _] in row.as_chunks::<4>().0.iter().step_by(stride) {
            rgba.extend_from_slice(&[r, g, b, 255]);
        }
    }
    Preview {
        width,
        height,
        bounds: [
            0.0,
            top as f32 / frame.height as f32,
            right as f32 / frame.width as f32,
            (bottom - top) as f32 / frame.height as f32,
        ],
        rgba: BASE64_STANDARD.encode(rgba),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_image_keeps_both_edges_and_the_masked_corner() {
        let mut frame = Frame {
            pixels: vec![97; 2560 * 1440 * 4],
            width: 2560,
            height: 1440,
        };
        let end = frame.pixels.len();
        frame.pixels[end - 4..].fill(0);
        let shot = client(&frame);
        assert_eq!((shot.width, shot.height), (2560, 1440));
        assert_eq!(shot.bounds, [0., 0., 1., 1.]);
        let data = BASE64_STANDARD.decode(shot.rgba).expect("valid pixels");
        assert_eq!(&data[..4], &[97, 97, 97, 255]);
        assert_eq!(&data[end - 4..], &[0, 0, 0, 255]);
    }

    #[test]
    fn includes_only_the_list_region_in_display_order() {
        for (width, height) in [(800, 450), (2048, 1152), (3440, 1440)] {
            let mut frame = Frame {
                pixels: vec![97; width * height * 4],
                width,
                height,
            };
            for y in height / 12..height * 91 / 100 {
                let start = y * width * 4;
                frame.pixels[start..start + (width * 44 / 100) * 4].fill(0);
            }
            let first = (height / 12) * width * 4;
            frame.pixels[first..first + 4].copy_from_slice(&[42, 21, 10, 0]);
            let preview = list(&frame);
            assert!(preview.width <= 1100 && preview.height <= 1100);
            let pixels = BASE64_STANDARD.decode(preview.rgba).expect("valid base64");
            assert_eq!(pixels.len(), preview.width * preview.height * 4);
            assert_eq!(&pixels[..4], &[10, 21, 42, 255]);
            assert!(!pixels.contains(&97));
            assert!(preview.bounds[1] + preview.bounds[3] < 0.92);
        }
    }
}
