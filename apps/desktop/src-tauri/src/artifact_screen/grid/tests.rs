// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::*;

fn paint(frame: &mut Frame, x: usize, y: usize, w: usize, h: usize, color: [u8; 3]) {
    for row in y..y + h {
        for col in x..x + w {
            let i = (row * frame.width + col) * 4;
            frame.pixels[i..i + 3].copy_from_slice(&[color[2], color[1], color[0]]);
        }
    }
}

fn draw(frame: &mut Frame, x: usize, y: usize, w: usize, selected: bool) {
    let height = w * 121 / 100;
    if selected {
        let border = w / 22;
        paint(
            frame,
            x - border,
            y - border,
            w + 2 * border,
            height + 2 * border,
            [255; 3],
        );
        paint(
            frame,
            x - border + 2,
            y - border + 2,
            w + 2 * border - 4,
            height + 2 * border - 4,
            [55, 85, 121],
        );
    }
    paint(frame, x, y, w, w, [156, 115, 61]);
    paint(frame, x, y + w, w, height - w, [235, 227, 219]);
    paint(
        frame,
        x + 2 * w / 5,
        y + w + w / 24,
        w / 5,
        w / 8,
        [54, 67, 94],
    );
}

fn blank(height: usize) -> Frame {
    let width = height * 16 / 9;
    Frame {
        width,
        height,
        pixels: vec![36; width * height * 4],
    }
}

#[test]
fn measures_scrolled_rows_without_grid_coordinates_or_drawn_labels() {
    for h in [450, 720, 1080, 1152, 1440, 2160] {
        let mut frame = blank(h);
        let w = h * 115 / 1000;
        for i in 0..8 {
            draw(
                &mut frame,
                h / 30 + i % 4 * w * 114 / 100,
                h / 7 + i / 4 * w * 135 / 100,
                w,
                i == 6,
            );
        }
        let found = tiles(&frame);
        assert_eq!(found.len(), 8, "height {h}");
        assert!(found[6].selected, "height {h}");
        assert_eq!(found.iter().filter(|t| t.selected).count(), 1);
        for t in found {
            let [x, y, w, h] = t.rect(&frame);
            assert!(x > 0.0 && y > 0.0 && x + w < 0.45 && y + h < 0.92);
        }
    }
}

#[test]
fn strips_and_selection_follow_the_measured_four_column_layout() {
    let mut frame = blank(1152);
    for (i, x) in [40, 190, 341, 493].into_iter().enumerate() {
        for (row, y) in [136, 315, 494, 673, 852].into_iter().enumerate() {
            draw(&mut frame, x, y, 133, i == 3 && row == 1);
        }
    }
    let found = tiles(&frame);
    assert_eq!(found.len(), 20);
    assert!(found[7].selected);
    assert!(found[0].same_place(found[0]));
    assert!(!found[0].same_place(found[1]));
    assert!(!found[0].same_place(found[4]));
}

#[test]
fn different_card_backgrounds_are_equivalent_and_the_detail_panel_is_excluded() {
    let mut frame = blank(1080);
    draw(&mut frame, 100, 200, 124, false);
    paint(&mut frame, 100, 200, 124, 124, [97, 69, 144]);
    draw(&mut frame, 1420, 200, 124, false);
    assert_eq!(tiles(&frame).len(), 1);
}

#[test]
fn translucent_selection_and_a_broken_lower_edge_keep_the_same_grid() {
    let mut frame = blank(720);
    paint(&mut frame, 0, 74, 410, 123, [45, 110, 140]);
    for x in [25, 119, 214, 308] {
        draw(&mut frame, x, 84, 84, false);
    }
    for x in [23, 109] {
        paint(&mut frame, x, 100, 1, 70, [156, 222, 249]);
    }
    paint(&mut frame, 67, 185, 39, 2, [219, 212, 202]);
    paint(&mut frame, 174, 185, 4, 5, [235, 227, 219]);
    let mut grid = Grid::find(&frame);
    assert_eq!(grid.squares.len(), 4);
    assert!(grid.reviewable());
    assert_eq!(grid.active(), Some(0));
    grid.squares[2].selected = true;
    assert!(grid.active().is_none());
    grid.squares.remove(1);
    assert!(!grid.reviewable());
}

#[test]
#[ignore = "requires a synthetic artifact list and a Chinese Windows OCR language pack"]
fn synthetic_list() -> anyhow::Result<()> {
    use super::super::{Target, panel};

    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_LIST")?)?;
    anyhow::ensure!(pixels.len() == 2048 * 1152 * 4);
    let mut frame = Frame {
        pixels,
        width: 2048,
        height: 1152,
    };
    let original = frame.pixels.clone();
    for (row, y) in [136, 315].into_iter().enumerate() {
        for (col, x) in [40, 190, 341, 493].into_iter().enumerate() {
            draw(&mut frame, x, y, 133, row == 0 && col == 0);
            for dy in 133..160 {
                let i = ((y + dy) * frame.width + x) * 4;
                frame.pixels[i..i + 133 * 4].copy_from_slice(&original[i..i + 133 * 4]);
            }
        }
    }
    let words: panel::Vocabulary = serde_json::from_value(serde_json::json!({
        "slots":["\u{751f}\u{4e4b}\u{82b1}","\u{6b7b}\u{4e4b}\u{7fbd}"],"characters":["\u{6d4b}\u{8bd5}\u{89d2}\u{8272}"], "sets":["\u{6d4b}\u{8bd5}\u{5957}\u{88c5}"],
        "mains":[["\u{751f}\u{547d}\u{503c}",false,[0]]],"stats":[["\u{653b}\u{51fb}\u{529b}","19"],["\u{9632}\u{5fa1}\u{529b}","16"],["\u{66b4}\u{51fb}\u{7387}","3.5%"]]
    }))?;
    let mut target = Target {
        character: "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}".into(),
        slot: "\u{751f}\u{4e4b}\u{82b1}".into(),
        set: "\u{6d4b}\u{8bd5}\u{5957}\u{88c5}".into(),
        main: ["\u{751f}\u{547d}\u{503c}".into(), "717".into()],
        substats: [
            ("\u{653b}\u{51fb}\u{529b}", "19"),
            ("\u{9632}\u{5fa1}\u{529b}", "16"),
            ("\u{66b4}\u{51fb}\u{7387}", "3.5%"),
        ]
        .map(|(n, v)| [n.into(), v.into()])
        .to_vec(),
    };
    let grid = Grid::find(&frame);
    let panel = panel::recognize_panel(&frame, &words, false, false)
        .map_err(|_| anyhow::anyhow!("OCR failed"))?;
    assert_eq!(grid.active(), Some(0));
    assert_eq!(grid.squares.len(), 8);
    assert!(panel.can_review(&words, &target));
    assert_eq!(panel.detail().2.len(), 3);
    assert!(panel.matches_target(&words, &target, &[0, 1, 2]));
    target.substats[0][1] = "20".into();
    assert!(!panel.matches_target(&words, &target, &[0, 1, 2]));
    Ok(())
}
