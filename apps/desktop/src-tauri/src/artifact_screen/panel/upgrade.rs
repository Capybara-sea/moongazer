// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The enhancement page has the slot in the title and a separate column of
//! unsigned values. Material previews must not be mistaken for completed rolls.

use serde::Serialize;

use super::{Frame, Line, Panel, View, Vocabulary, clean, crop, unique};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Readout {
    level: Option<u8>,
    main_value: Option<f32>,
    rolls: Vec<(usize, f32)>,
}

fn title(lines: &[Line]) -> String {
    let mut parts: Vec<_> = lines.iter().filter(|l| l.x < 0.48 && l.y < 0.1).collect();
    parts.sort_by(|a, b| a.x.total_cmp(&b.x));
    clean(&parts.iter().map(|l| l.text.as_str()).collect::<String>())
}

// OCR splits the slash and can add punctuation around a name. Compare the
// entire suffix in the slot's vocabulary to avoid matching a shorter name.
fn identity(lines: &[Line], words: &Vocabulary) -> (Option<usize>, Option<usize>) {
    let header = title(lines);
    let slot = unique(&words.slots, |name| header.contains(name));
    let set = slot.and_then(|slot| {
        let letters = |s: &str| {
            s.chars()
                .filter(|c| c.is_alphanumeric())
                .collect::<String>()
        };
        let suffix = letters(header.split_once(&clean(&words.slots[slot]))?.1);
        unique(words.pieces.get(slot)?, |name| {
            !suffix.is_empty() && letters(name) == suffix
        })
        .filter(|&i| i < words.sets.len())
    });
    (slot, set)
}

fn level(lines: &[Line], right: f32) -> Option<u8> {
    lines
        .iter()
        .filter(|l| (0.48..right).contains(&l.x) && (0.10..0.17).contains(&l.y))
        .filter_map(|l| {
            let text = clean(&l.text);
            let digits = text.strip_prefix(['+', '\u{5341}'])?;
            let value = digits.split(['+', '\u{2192}']).next()?.parse::<u8>().ok()?;
            (value <= 20).then_some((l.x, value))
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, n)| n)
}

pub(super) fn detect(lines: &[Line], words: &Vocabulary) -> bool {
    let action = lines.iter().any(|l| {
        l.x > 0.58 && l.y > 0.62 && l.y < 0.97 && {
            let v = clean(&l.text);
            v.contains("\u{5f3a}\u{5316}")
                || v.contains("enhance")
                || v == "autoadd"
                || v == "\u{81ea}\u{52a8}\u{6dfb}\u{52a0}"
        }
    });
    let rows = lines
        .iter()
        .filter(|l| {
            if !(0.5..0.84).contains(&l.x) || !(0.27..0.52).contains(&l.y) {
                return false;
            }
            let label = clean(&l.text);
            words
                .rolls
                .iter()
                .any(|(name, _)| label.contains(&clean(name)))
        })
        .count();
    let title = title(lines);
    let header = unique(&words.slots, |name| title.contains(name)).is_some();
    let badge = level(lines, 0.8).is_some();
    (action && (header || badge) && rows >= 1) || (header && badge && rows >= 2)
}

// An activation or upgrade hint can push all four substats down one row.
const MAIN: usize = 237;
const ROWS: [usize; 6] = [MAIN, 303, 352, 401, 450, 499];

// Join the two columns of each row before OCR. Windows often skips a
// detached two-digit flat value. Leave the experience bar, roll icons and
// green projected totals outside the joined row.
fn join_columns(frame: &Frame) -> Frame {
    let (w, h) = (frame.width, frame.height);
    let x = |n: usize| w.saturating_sub(n * h / 1000);
    let start = x(670);
    let end = x(35);
    let width = end - start;
    let mut joined = Frame {
        width,
        height: h,
        pixels: vec![0; width * h * 4],
    };
    for center in ROWS {
        let band = h * (center - 20) / 1000..h * (center + 20) / 1000;
        let visible = |at: usize| {
            band.clone().any(|y| {
                frame.pixels[(y * w + at) * 4..][..3]
                    .iter()
                    .all(|n| *n > 195)
            })
        };
        // With materials selected the current main value is centered in
        // the panel. Require more than a stray spark in that column and
        // exclude both the arrow and the projected value on its right.
        let centered =
            center == MAIN && (x(390)..x(344)).filter(|&i| visible(i)).count() >= h / 100;
        let (label_end, number_start, number_end) = if centered {
            (x(420), x(420), x(310))
        } else {
            (x(360), x(340), end)
        };
        let Some(last) = (start..label_end).rev().find(|&i| visible(i)) else {
            continue;
        };
        let Some(first) = (number_start..number_end).find(|&i| visible(i)) else {
            continue;
        };
        let label = last + 1 - start;
        let digits = number_end - first;
        let pad = h / 60;
        let offset = pad + label + h / 130;
        if offset + digits > width {
            continue;
        }
        for row in band {
            let from = &frame.pixels[row * w * 4..];
            let to = &mut joined.pixels[row * width * 4..];
            to[pad * 4..(pad + label) * 4].copy_from_slice(&from[start * 4..(last + 1) * 4]);
            to[offset * 4..(offset + digits) * 4].copy_from_slice(&from[first * 4..number_end * 4]);
        }
    }
    joined
}

fn columns(joined: &Frame, english: bool, bright: bool) -> Vec<Line> {
    let (threshold, height) = if bright { (175, 2040.) } else { (142, 2700.) };
    crop::labels(joined, english, 0..100, 19..54, height, |r, g, b| {
        r.min(g).min(b).saturating_sub(threshold)
    })
}

fn value(text: &str, label: &str, percent: bool) -> Option<f32> {
    let number = text
        .trim_start_matches(['.', ','])
        .strip_prefix(&clean(label))?;
    let number = number.strip_prefix('+').unwrap_or(number);
    let number = number.split(['\u{2192}', '\u{25b6}', '>']).next()?;
    let number = if percent {
        let n = number.strip_suffix('%').unwrap_or(number);
        let (part, decimal) = n.split_once('.')?;
        if decimal.len() != 1
            || !decimal.as_bytes()[0].is_ascii_digit()
            || part.is_empty()
            || !part.bytes().all(|c| c.is_ascii_digit())
        {
            return None;
        }
        n
    } else {
        if !number.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        number
    };
    let n = number.parse::<f32>().ok()?;
    (n > 0. && n <= if percent { 100. } else { 5000. }).then_some(n)
}

fn read_rows(lines: &[Line], words: &Vocabulary, panel: &mut Panel, result: &mut Readout) {
    for row in ROWS {
        let center = row as f32 / 1000.;
        let mut parts: Vec<_> = lines
            .iter()
            .filter(|l| (l.y - center).abs() < 0.02)
            .collect();
        parts.sort_by(|a, b| a.x.total_cmp(&b.x));
        let text = clean(&parts.iter().map(|l| l.text.as_str()).collect::<String>());
        if row == MAIN {
            for (i, (label, unit, slots)) in words.mains.iter().enumerate() {
                if panel.slot.is_none_or(|slot| slots.contains(&slot))
                    && let Some(n) = value(&text, label, *unit)
                {
                    panel.main = Some(i);
                    result.main_value = Some(n);
                    break;
                }
            }
        } else {
            for (i, (label, unit)) in words.rolls.iter().enumerate() {
                if let Some(n) = value(&text, label, *unit) {
                    result.rolls.push((i, n));
                    if result.rolls.len() == 4 {
                        return;
                    }
                    break;
                }
            }
        }
    }
}

pub(super) fn read(frame: &Frame, lines: &[Line], words: &Vocabulary, english: bool) -> Panel {
    let mut panel = super::read(&[], words);
    panel.view = View::Enhancement;
    (panel.slot, panel.set) = identity(lines, words);
    if panel.set.is_none() {
        let (slot, set) = identity(&crop::header(frame, english), words);
        if panel.slot.is_none() || slot == panel.slot {
            panel.slot = slot;
            panel.set = set;
        }
    }
    // The second badge is a preview even if OCR missed the first one.
    let badge_end = 1. - 0.63 * frame.height as f32 / frame.width as f32;
    let mut best = Readout {
        level: level(lines, badge_end),
        main_value: None,
        rolls: vec![],
    };
    if best.level.is_none() {
        let extra = crop::labels(frame, english, 48..80, 10..17, 2700., |r, g, b| {
            r.min(g).min(b).saturating_sub(142)
        });
        best.level = level(&extra, badge_end);
    }
    let joined = join_columns(frame);
    for bright in [false, true] {
        let mut candidate = Readout {
            level: best.level,
            main_value: None,
            rolls: vec![],
        };
        read_rows(
            &columns(&joined, english, bright),
            words,
            &mut panel,
            &mut candidate,
        );
        if candidate.main_value.is_some() {
            best.main_value = candidate.main_value;
        }
        if candidate.rolls.len() > best.rolls.len() {
            best.rolls = candidate.rolls
        }
        if best.rolls.len() == 4 && panel.main.is_some() {
            break;
        }
    }
    panel.upgrade = Some(best);
    panel
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words() -> Vocabulary {
        Vocabulary {
            characters: vec![],
            sets: vec!["Sample".into(), "Other".into()],
            pieces: vec![
                vec!["Test's Bloom".into(), "Bloom".into()],
                vec!["Hourglass".into(), "Clock".into()],
            ],
            slots: vec!["Flower".into(), "Sands".into()],
            mains: vec![("HP".into(), false, vec![0]), ("HP".into(), true, vec![1])],
            stats: vec![],
            rolls: vec![
                ("ATK".into(), false),
                ("ATK".into(), true),
                ("CRIT DMG".into(), true),
            ],
        }
    }

    fn line(text: &str, x: f32, y: f32) -> Line {
        Line {
            text: text.to_owned(),
            x,
            y,
        }
    }

    #[test]
    fn enhance_button_alone_cannot_identify_an_upgrade() {
        let words = words();
        let lines = [
            line("Enhance", 0.91, 0.94),
            line("Flower / Sample", 0.12, 0.05),
            line("ATK", 0.63, 0.30),
            line("CRIT DMG", 0.63, 0.35),
            line("+4", 0.63, 0.14),
        ];
        assert!(!detect(&lines[..2], &words));
        assert!(detect(&lines[..3], &words));
        assert!(detect(&lines[1..], &words));
        assert_eq!(identity(&lines, &words), (Some(0), None));
        assert_eq!(level(&lines, 0.65), Some(4));
    }

    #[test]
    fn only_a_unique_full_piece_title_in_the_right_slot_identifies_the_set() {
        let mut words = words();
        let header = [
            line("Test\u{2019}s Bloom.", 0.23, 0.05),
            line("Flower /", 0.10, 0.05),
            line("Clock", 0.23, 0.23),
        ];
        assert_eq!(identity(&header, &words), (Some(0), Some(0)));
        let read = |name: &str| [line(name, 0.12, 0.05)];
        assert_eq!(identity(&read("Flower / Clock"), &words), (Some(0), None));
        assert_eq!(identity(&read("Sands / Clock"), &words), (Some(1), Some(1)));
        assert_eq!(
            identity(&read("Flower / Other Bloom"), &words),
            (Some(0), None)
        );
        assert_eq!(identity(&read("Bloom"), &words), (None, None));
        words.pieces[0][1] = "Tests Bloom".into();
        assert_eq!(identity(&header, &words), (Some(0), None));
    }

    #[test]
    fn reads_the_current_level_and_values_before_the_material_preview() {
        let lines = [
            line("+16", 0.76, 0.14),
            line("+8", 0.63, 0.14),
            line("+4", 0.15, 0.14),
        ];
        assert_eq!(level(&lines, 0.65), Some(8));
        assert_eq!(level(&[line("+8 \u{2192} +16", 0.63, 0.14)], 0.65), Some(8));
        assert_eq!(level(&[line("+21", 0.63, 0.14)], 0.65), None);
        assert_eq!(level(&[line("+8", 0.658, 0.14)], 0.65), None);
        assert_eq!(value("hp2342\u{2192}3967", "HP", false), Some(2342.));
        assert_eq!(value("atk5.8%", "ATK", false), None);
        assert_eq!(value("atk19", "ATK", true), None);
        assert_eq!(value("atk1,9", "ATK", false), None);
        assert_eq!(value("atk5.8%19", "ATK", true), None);
    }

    #[test]
    fn joins_only_the_current_main_value_when_materials_are_selected() {
        let mut frame = Frame {
            width: 1600,
            height: 1000,
            pixels: vec![0; 1600 * 1000 * 4],
        };
        let row = MAIN * frame.width * 4;
        frame.pixels[row + 935 * 4..row + 1010 * 4].fill(220);
        frame.pixels[row + 1500 * 4..row + 1550 * 4].fill(240);
        let count = |image: &Frame, ink| image.pixels.iter().filter(|&&v| v == ink).count();
        // A single bright particle between the label and the value is not a number.
        frame.pixels[row + 1230 * 4..row + 1231 * 4].fill(255);
        let normal = join_columns(&frame);
        assert_eq!(count(&normal, 240), 50 * 4);

        frame.pixels[row + 1200 * 4..row + 1260 * 4].fill(250);
        let preview = join_columns(&frame);
        assert_eq!(count(&preview, 220), 75 * 4);
        assert_eq!(count(&preview, 250), 60 * 4);
        assert_eq!(count(&preview, 240), 0);
    }

    #[test]
    fn reads_four_shifted_rows_but_skips_the_activation_hint_and_inactive_roll() {
        let mut words = words();
        words.rolls.push(("DEF".into(), false));
        let mut lines = [
            line("Activate 1 substat", 0.1, 0.30),
            line("ATK 19", 0.1, 0.352),
            line("ATK 5.8%", 0.1, 0.401),
            line("CRIT DMG 7.8%", 0.1, 0.450),
            line("DEF (Inactive) 16", 0.1, 0.499),
        ];
        let rolls = |lines: &[Line]| {
            let mut panel = super::super::read(&[], &words);
            let mut result = Readout {
                level: None,
                main_value: None,
                rolls: vec![],
            };
            read_rows(lines, &words, &mut panel, &mut result);
            result.rolls
        };
        assert_eq!(rolls(&lines).len(), 3);
        lines[4] = line("DEF 16", 0.1, 0.499);
        assert_eq!(rolls(&lines), [(0, 19.), (1, 5.8), (2, 7.8), (3, 16.)]);
    }

    #[test]
    fn combines_only_fragments_from_the_same_row_and_respects_slot_units() {
        let words = words();
        let lines = [
            line("HP", 0.1, 0.237),
            line("2,342", 0.32, 0.237),
            line("19", 0.55, 0.302),
            line("ATK", 0.1, 0.305),
            line("ATK 5.8%", 0.1, 0.352),
            line("CRIT DMG 7.8", 0.1, 0.401),
            line("ATK", 0.1, 0.45),
            line("17", 0.55, 0.55),
        ];
        let mut panel = super::super::read(&[], &words);
        panel.slot = Some(0);
        let mut readout = Readout {
            level: Some(8),
            main_value: None,
            rolls: vec![],
        };
        read_rows(&lines, &words, &mut panel, &mut readout);
        assert_eq!(panel.main, Some(0));
        assert_eq!(readout.main_value, Some(2342.));
        assert_eq!(readout.rolls, [(0, 19.), (1, 5.8), (2, 7.8)]);
        panel.main = None;
        panel.slot = Some(1);
        read_rows(&lines[..2], &words, &mut panel, &mut readout);
        assert_eq!(panel.main, None);
    }
}
