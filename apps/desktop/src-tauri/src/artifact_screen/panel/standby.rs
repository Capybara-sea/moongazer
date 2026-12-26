// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::{Error, Frame, Line, Panel, View, Vocabulary, artifacts, clean, list_action, read};

// The Artifacts entry is present in the sidebar on every character tab.
// The set bonus and details labels on the right belong to the open tab.
fn overview(lines: &[Line]) -> bool {
    lines.iter().any(|line| {
        if line.x <= 0.64 {
            return false;
        }
        let value = clean(&line.text);
        [
            "\u{5957}\u{88c5}\u{6548}\u{679c}",
            "\u{5957}\u{88c5}\u{52a0}\u{6210}",
            "\u{5723}\u{9057}\u{7269}\u{8be6}\u{60c5}",
            "setbonus",
            "artifactdetails",
        ]
        .iter()
        .any(|label| value.contains(label))
    })
}

pub(super) fn classify(panel: &mut Panel, lines: &[Line]) {
    if panel.list || !matches!(panel.view, View::Character | View::Unknown | View::Artifact) {
        return;
    }
    if overview(lines)
        || (panel.slot.is_some()
            && (panel.main.is_some() || panel.set.is_some() || panel.stats.len() >= 2))
    {
        panel.view = View::Artifact;
    } else if panel.view == View::Artifact {
        // A set name in a reward dialog is not the artifact screen.
        panel.view = View::Unknown;
    }
}

// Read the title, the upper part of the detail panel and the action row in
// one OCR pass. A positive hint always goes through full recognition on the
// same frame. The probe cannot produce a selection, a verdict or an outline.
pub(super) fn probe(
    frame: &Frame,
    words: &Vocabulary,
    english: bool,
) -> Result<Option<Panel>, Error> {
    let width = frame.width * 48 / 100;
    let mut regions = Vec::new();
    let mut pixels = Vec::new();
    for (left, right, top, bottom) in [(0, 48, 0, 14), (64, 100, 10, 56), (60, 100, 82, 97)] {
        let x = frame.width * left / 100;
        let w = frame.width * right / 100 - x;
        let y = frame.height * top / 100;
        let rows = frame.height * bottom / 100 - y;
        let start = pixels.len() / (width * 4);
        regions.push((start, rows, x, y));
        pixels.resize((start + rows + 4) * width * 4, 0);
        for row in 0..rows {
            let src = ((y + row) * frame.width + x) * 4;
            let dst = (start + row) * width * 4;
            pixels[dst..dst + w * 4].copy_from_slice(&frame.pixels[src..src + w * 4]);
        }
    }
    let strip = Frame {
        width,
        height: pixels.len() / (width * 4),
        pixels,
    };
    let mut lines = artifacts::recognize(&strip, english).map_err(|_| Error::Ocr)?;
    lines.retain_mut(|line| {
        let row = line.y * strip.height as f32;
        for &(start, rows, x, y) in &regions {
            if (start..start + rows).contains(&(row as usize)) {
                line.x = (x as f32 + line.x * strip.width as f32) / frame.width as f32;
                line.y = (y as f32 + row - start as f32) / frame.height as f32;
                return true;
            }
        }
        false
    });
    Ok(passive(&lines, words, [frame.width, frame.height]))
}

fn passive(lines: &[Line], words: &Vocabulary, size: [usize; 2]) -> Option<Panel> {
    let mut panel = read(lines, words);
    if panel.view != View::Inventory
        && (matches!(panel.view, View::Artifact | View::Salvage)
            || panel.slot.is_some()
            || panel.set.is_some()
            || overview(lines)
            || lines.iter().any(|l| {
                let v = clean(&l.text);
                l.y > 0.8
                    && (list_action(&v) || v.contains("enhance") || v.contains("\u{5f3a}\u{5316}"))
            }))
    {
        return None;
    }
    panel.size = size;
    panel.main = None;
    panel.stats.clear();
    panel.slot = None;
    panel.set = None;
    Some(panel)
}

#[cfg(test)]
mod tests {
    use super::super::tests::{line, words};
    use super::*;

    #[test]
    #[ignore = "requires a local 16:9 BGRA frame and Chinese OCR vocabulary"]
    fn wakes_for_artifact_pages() -> anyhow::Result<()> {
        let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_ARTIFACT_FRAME")?)?;
        let words: Vocabulary =
            serde_json::from_slice(&std::fs::read(std::env::var("MOONGAZER_TEST_WORDS")?)?)?;
        let unit = (pixels.len() / (16 * 9 * 4)).isqrt();
        anyhow::ensure!(unit >= 50 && pixels.len() == unit * unit * 16 * 9 * 4);
        let frame = Frame {
            pixels,
            width: unit * 16,
            height: unit * 9,
        };
        anyhow::ensure!(
            probe(&frame, &words, false).is_ok_and(|p| p.is_none()),
            "probe missed page"
        );
        let panel = super::super::recognize_panel(&frame, &words, false, false)
            .map_err(|_| anyhow::anyhow!("OCR failed"))?;
        let expected = std::env::var("MOONGAZER_TEST_ARTIFACT_PAGE")?;
        anyhow::ensure!(
            serde_json::to_value(panel.view)? == expected,
            "unexpected page"
        );
        Ok(())
    }

    #[test]
    fn character_name_is_remembered_without_opening_the_card_on_other_tabs() {
        let mut menu = line("Artifacts", 0.12);
        menu.y = 0.36;
        let mut lines = vec![line("Pyro / Test", 0.15), menu];
        let words = words();
        let result = passive(&lines, &words, [1920, 1080]).expect("character only");
        assert!(result.view == View::Character && result.character == Some(0));
        assert!(result.grid.is_empty() && !result.list);
        lines.push(line("Set Bonus", 0.8));
        assert!(passive(&lines, &words, [1920, 1080]).is_none());
        let mut result = read(&lines, &words);
        classify(&mut result, &lines);
        assert!(result.view == View::Artifact && result.character == Some(0));
    }

    #[test]
    fn only_a_full_read_can_open_either_panel() {
        for lines in [
            vec![line("Flower", 0.78), line("HP 100", 0.8)],
            vec![line("Plume / Sample", 0.2)],
            vec![line("Salvage Artifacts", 0.2)],
            vec![line("Discard Artifacts", 0.2)],
        ] {
            assert!(passive(&lines, &words(), [2560, 1440]).is_none());
        }
        let reward = [line("Sample", 0.8)];
        let mut panel = read(&reward, &words());
        classify(&mut panel, &reward);
        assert!(panel.view == View::Unknown);
        let bag = [
            line("Inventory", 0.1),
            line("Flower", 0.8),
            line("HP 100", 0.8),
        ];
        let result = passive(&bag, &words(), [2560, 1440]).expect("inventory");
        assert!(result.view == View::Inventory && result.slot.is_none());
    }
}
