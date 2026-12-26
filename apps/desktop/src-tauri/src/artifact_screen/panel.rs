// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Return recognized vocabulary indices and visible card boundaries. A partial
//! read must never authorize equipment input.

mod crop;
mod standby;
mod upgrade;

use serde::{Deserialize, Serialize};

use super::{Error, Frame, Line, clean, grid::Grid, has_stat, preview};
use crate::win::artifacts;

#[derive(Deserialize)]
pub struct Vocabulary {
    characters: Vec<String>,
    slots: Vec<String>,
    sets: Vec<String>,
    #[serde(default)]
    pieces: Vec<Vec<String>>,
    mains: Vec<(String, bool, Vec<usize>)>,
    stats: Vec<[String; 2]>,
    #[serde(default)]
    rolls: Vec<(String, bool)>,
}

#[derive(Deserialize)]
pub struct Combination {
    set: usize,
    main: usize,
    stats: Vec<usize>,
    pending: Option<usize>,
}

#[derive(Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum View {
    Character,
    Artifact,
    Enhancement,
    Salvage,
    Inventory,
    Unknown,
}

#[derive(Serialize)]
pub struct Panel {
    view: View,
    character: Option<usize>,
    slot: Option<usize>,
    set: Option<usize>,
    main: Option<usize>,
    stats: Vec<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    upgrade: Option<upgrade::Readout>,
    grid: Vec<[f32; 4]>,
    size: [usize; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    preview: Option<preview::Preview>,
    active: Option<usize>,
    list: bool,
}

fn unique(values: &[String], mut matches: impl FnMut(&str) -> bool) -> Option<usize> {
    let mut found = values.iter().enumerate().filter_map(|(index, value)| {
        let value = clean(value);
        (!value.is_empty() && matches(&value)).then_some(index)
    });
    let first = found.next()?;
    found.next().is_none().then_some(first)
}

fn is_name(title: &str, name: &str) -> bool {
    // The element icon and the slash can be split off or read as punctuation.
    // Match the whole name so a shorter one cannot shadow it.
    let title = title.trim_matches(|c: char| !c.is_alphanumeric());
    let Some(prefix) = title.strip_suffix(name) else {
        return false;
    };
    let prefix = prefix.trim_matches(|c: char| !c.is_alphanumeric());
    prefix.is_empty()
        || prefix.ends_with("\u{5143}\u{7d20}")
        || matches!(
            prefix,
            "pyro" | "cryo" | "anemo" | "dendro" | "electro" | "geo" | "hydro"
        )
}

fn remove_action(value: &str) -> bool {
    matches!(value, "\u{5378}\u{4e0b}" | "remove" | "unequip")
}

fn list_action(value: &str) -> bool {
    super::button(value) || remove_action(value) || value == "\u{66ff}\u{6362}"
}

fn equipped_name(label: &str) -> Option<&str> {
    let label = label.trim_matches(|c: char| !c.is_alphanumeric());
    label
        .strip_suffix("\u{5df2}\u{88c5}\u{5907}")
        .or_else(|| label.strip_prefix("equippedby"))
        .or_else(|| label.strip_prefix("equipped:"))
        .map(|name| name.trim_matches(|c: char| !c.is_alphanumeric()))
        .filter(|name| !name.is_empty())
}

fn worn_character(lines: &[Line], words: &Vocabulary) -> Option<usize> {
    let labels: Vec<_> = lines
        .iter()
        .filter(|line| line.x > 0.68 && (0.80..0.93).contains(&line.y))
        .map(|line| clean(&line.text))
        .collect();
    unique(&words.characters, |name| {
        labels
            .iter()
            .any(|label| equipped_name(label) == Some(name))
    })
}

// A percentage distinguishes two stats with the same translated label.
// The main stat's magnitude is irrelevant to identifying a piece.
fn main_unit(text: &str, label: &str, percent: bool) -> bool {
    let label = clean(label);
    !label.is_empty()
        && text.match_indices(&label).any(|(at, _)| {
            let value = &text[at + label.len()..];
            let count = value.bytes().take_while(u8::is_ascii_digit).count();
            if count == 0 {
                return false;
            }
            let rest = &value[count..];
            if percent {
                rest.starts_with('%')
                    || rest.strip_prefix('.').is_some_and(|fraction| {
                        let n = fraction.bytes().take_while(u8::is_ascii_digit).count();
                        n == 1 && fraction[n..].starts_with('%')
                    })
            } else {
                !rest.starts_with(['.', '%', ',', '/'])
            }
        })
}

impl Panel {
    pub(super) fn selection(&mut self, grid: &Grid, frame: &Frame) {
        self.size = [frame.width, frame.height];
        self.grid = grid.squares.iter().map(|t| t.rect(frame)).collect();
        self.active = grid.active();
    }

    fn can_preview(&self) -> bool {
        self.list || (self.view == View::Artifact && self.grid.len() >= 2)
    }

    fn needs_detail(&self) -> bool {
        self.slot.is_none() || self.main.is_none() || self.set.is_none() || self.stats.len() < 4
    }

    pub(super) fn matches_target(
        &self,
        words: &Vocabulary,
        target: &super::Target,
        active: &[usize],
    ) -> bool {
        self.can_review(words, target)
            && self.set.and_then(|i| words.sets.get(i)) == Some(&target.set)
            && self
                .main
                .and_then(|i| words.mains.get(i))
                .is_some_and(|(name, percent, _)| {
                    *name == target.main[0] && *percent == target.main[1].ends_with('%')
                })
            && active.len() == target.substats.len()
            && target
                .substats
                .iter()
                .all(|pair| active.iter().any(|&i| words.stats.get(i) == Some(pair)))
    }

    pub(super) fn can_review(&self, words: &Vocabulary, target: &super::Target) -> bool {
        self.list
            && self.slot.and_then(|i| words.slots.get(i)) == Some(&target.slot)
            && self
                .character
                .is_none_or(|i| words.characters.get(i) == Some(&target.character))
            && self.main.is_some()
            && self.set.is_some()
            && (3..=4).contains(&self.stats.len())
    }

    // A fourth unreadable row can make a three-line match ambiguous.
    pub(super) fn unique<'a>(&self, candidates: &'a [Combination]) -> Option<&'a [usize]> {
        let mut found = candidates.iter().filter(|piece| {
            self.main == Some(piece.main)
                && self.set == Some(piece.set)
                && self
                    .stats
                    .iter()
                    .all(|i| piece.stats.contains(i) || Some(*i) == piece.pending)
        });
        let active = &found.next()?.stats;
        (found.next().is_none() && active.iter().all(|i| self.stats.contains(i)))
            .then_some(active.as_slice())
    }

    pub(super) fn detail(&self) -> (Option<usize>, Option<usize>, &[usize]) {
        (self.set, self.main, &self.stats)
    }
}

pub(super) fn read(lines: &[Line], words: &Vocabulary) -> Panel {
    read_detail(lines, words, None)
}

// Decimal substats are always percentages. Restore a dropped trailing sign
// only on a complete signed line with the same name, digits and decimal point.
fn detail_text(raw: &str) -> String {
    // A particle can add a bullet after a complete signed row. Keep
    // decimal separators and incomplete numbers intact.
    let raw = raw.trim_end();
    let raw = if raw.contains(['+', '\u{ff0b}', '\u{5341}']) {
        raw.strip_suffix('\u{b7}').unwrap_or(raw)
    } else {
        raw
    };
    let mut value = clean(raw).replace(['\u{5341}', '\u{fe62}'], "+");
    if value.ends_with("%.") || value.ends_with("%,") {
        value.pop();
    }
    // Windows OCR can render the next row's bullet as a decimal separator.
    // Keep leading punctuation on numeric fragments of the previous row.
    let label = value.trim_start_matches(['.', ',']);
    if label.starts_with(char::is_alphabetic) {
        value.drain(..value.len() - label.len());
    }
    if let Some((label, number)) = value.split_once('+')
        && !label.is_empty()
        && let Some((whole, digit)) = number.split_once('.')
        && (1..=2).contains(&whole.len())
        && digit.len() == 1
        && whole
            .bytes()
            .chain(digit.bytes())
            .all(|b| b.is_ascii_digit())
    {
        value.push('%');
    }
    value
}

fn salvage_title(text: &str) -> bool {
    let letters: String = text.chars().filter(|c| c.is_alphanumeric()).collect();
    letters.contains("\u{5723}\u{9057}\u{7269}\u{5206}\u{89e3}")
        || letters.contains("\u{5723}\u{9057}\u{7269}\u{5f03}\u{7f6e}")
        || letters.contains("\u{5f03}\u{7f6e}\u{5723}\u{9057}\u{7269}")
        || letters.contains("artifactsalvage")
        || letters.contains("salvageartifacts")
        || letters.contains("artifactsalvaging")
        || letters.contains("artifactdiscard")
        || letters.contains("discardartifacts")
}

fn read_detail(lines: &[Line], words: &Vocabulary, known_slot: Option<usize>) -> Panel {
    let mut header = Vec::new();
    let mut panel = String::new();
    let mut main_text = String::new();
    let mut labels = Vec::new();
    let mut menu = false;
    let mut actions = 0;
    let mut remove = false;
    let mut picker = false;
    for line in lines {
        let value = clean(&line.text);
        // The party list on the right is not part of the character header.
        if line.x < 0.40 && line.y < 0.14 {
            header.push(value.clone());
        }
        if line.y > 0.80 && line.y < 0.98 {
            if line.x > 0.60 && list_action(&value) {
                actions += 1;
                remove |= remove_action(&value);
            }
            picker |= matches!(
                value.as_str(),
                "\u{786e}\u{8ba4}"
                    | "\u{786e}\u{5b9a}"
                    | "\u{81ea}\u{52a8}\u{6dfb}\u{52a0}"
                    | "\u{6467}\u{6bc1}"
                    | "confirm"
                    | "autoadd"
                    | "destroy"
            );
        }
        if line.x < 0.25
            && matches!(
                value.as_str(),
                "\u{547d}\u{4e4b}\u{5ea7}" | "\u{5929}\u{8d4b}" | "constellation" | "talents"
            )
        {
            menu = true;
        }
        if line.x > 0.64 && line.y < 0.92 {
            let value = detail_text(&line.text);
            if line.y < 0.38 {
                main_text.push_str(&value);
                if !value.contains('+') {
                    labels.push(value.clone());
                }
            }
            panel.push_str(&value);
        }
    }
    let salvage = salvage_title(&header.concat());
    let inventory = header
        .iter()
        .any(|v| v.starts_with("\u{80cc}\u{5305}") || v.starts_with("inventory"));
    let mut name_seen = false;
    let character = unique(&words.characters, |name| {
        let found = header.iter().any(|label| is_name(label, name));
        name_seen |= found;
        found
    });
    let mut slot_seen = false;
    let slot = unique(&words.slots, |name| {
        let found = panel.contains(name) || header.iter().any(|v| v.contains(name));
        slot_seen |= found;
        found
    });
    let slot = if slot_seen { slot } else { known_slot };
    let set = unique(&words.sets, |name| panel.contains(name));
    // A set bonus below the rolls may itself contain a signed stat.
    let rolls = set
        .and_then(|i| panel.split_once(&clean(&words.sets[i])))
        .map_or(panel.as_str(), |(above, _)| above);
    let stats: Vec<_> = words
        .stats
        .iter()
        .enumerate()
        .filter_map(|(index, pair)| has_stat(rolls, pair, true).then_some(index))
        .collect();
    let mut mains = words
        .mains
        .iter()
        .enumerate()
        .filter_map(|(i, (label, percent, slots))| {
            if slot.is_some_and(|s| !slots.contains(&s)) {
                return None;
            }
            // The same label can mean flat HP on a flower or HP% on sands.
            // With the slot known, a standalone label is sufficient even
            // when the large digits are on a different OCR line.
            let standalone = slot.is_some()
                && labels.iter().any(|line| {
                    let name = clean(label);
                    !name.is_empty() && line.trim_matches(|c: char| !c.is_alphanumeric()) == name
                });
            (main_unit(&main_text, label, *percent) || standalone).then_some(i)
        });
    let main = mains.next().filter(|_| mains.next().is_none());
    let view = if salvage {
        View::Salvage
    } else if inventory {
        View::Inventory
    } else if name_seen || menu || header.iter().any(|v| v.contains("\u{5143}\u{7d20}/")) {
        View::Character
    } else if slot.is_some()
        || set.is_some()
        || header
            .iter()
            .any(|v| v.contains("\u{5723}\u{9057}\u{7269}") || v.contains("artifact"))
        || (main.is_some() && stats.len() >= 3)
    {
        View::Artifact
    } else {
        View::Unknown
    };
    // The enhancement material picker also has artifact tiles. Only the
    // character's artifact list has an equip, switch or remove action.
    let list = matches!(view, View::Character | View::Artifact)
        && slot.is_some()
        && !menu
        && !picker
        && actions == 1
        && (!name_seen || character.is_some())
        && !header.iter().any(|s| {
            s.contains("\u{5f3a}\u{5316}")
                || s.contains("enhancement")
                || s.contains("\u{9009}\u{62e9}\u{6750}\u{6599}")
                || s.contains("selectmaterial")
        });
    // Only Remove means this piece is on the character being edited.
    // Switch can show an equally legible badge for a different character.
    let character = if list && remove && !name_seen {
        worn_character(lines, words)
    } else {
        character
    };
    Panel {
        upgrade: None,
        grid: vec![],
        size: [0, 0],
        preview: None,
        active: None,
        list,
        view,
        character: if inventory || salvage {
            None
        } else {
            character
        },
        slot,
        set,
        main,
        stats,
    }
}

fn text_crop(frame: &Frame, left: usize, right: usize, bottom: usize) -> Frame {
    let x = frame.width * left / 100;
    let w = frame.width * right / 100 - x;
    let h = frame.height * bottom / 100;
    let scale = 2160_usize
        .div_ceil(frame.height)
        .clamp(1, 3)
        .min((4000 / w.max(1)).max(1));
    let width = w * scale;
    let height = h * scale;
    let mut pixels = Vec::with_capacity(width * height * 4);
    for row in frame.pixels.chunks_exact(frame.width * 4).take(h) {
        let start = pixels.len();
        for pixel in row.as_chunks::<4>().0.iter().skip(x).take(w) {
            let white = pixel[0].min(pixel[1]).min(pixel[2]);
            let ink = if left == 0 {
                255 - white.saturating_sub(155).saturating_mul(4)
            } else {
                // The light lower panel has dark text. Preserve both polarities.
                let brightest = pixel[0].max(pixel[1]).max(pixel[2]);
                let mid = u8::midpoint(white, brightest);
                mid.saturating_sub(72).saturating_mul(2)
            };
            for _ in 0..scale {
                pixels.extend_from_slice(&[ink, ink, ink, 255]);
            }
        }
        for _ in 1..scale {
            pixels.extend_from_within(start..start + width * 4);
        }
    }
    Frame {
        pixels,
        width,
        height,
    }
}

// Right-side text occasionally merges with neighboring columns. Read the
// detail area separately, keeping only compatible vocabulary indices.
fn retry_detail(frame: &Frame, words: &Vocabulary, english: bool, panel: &mut Panel) {
    let crop = text_crop(frame, 64, 100, 76);
    let Ok(mut lines) = artifacts::recognize(&crop, english) else {
        return;
    };
    for line in &mut lines {
        line.x = 0.64 + line.x * 0.36;
        line.y *= 0.76;
    }
    let extra = read_detail(&lines, words, panel.slot);
    merge_detail(panel, extra, words);
}

// Two crops of the same frame may each omit a different row. Merge only
// compatible readings. Conflicting values must not resolve to a third item.
fn merge_detail(panel: &mut Panel, extra: Panel, words: &Vocabulary) -> bool {
    if panel.slot.zip(extra.slot).is_some_and(|(a, b)| a != b)
        || panel.main.zip(extra.main).is_some_and(|(a, b)| a != b)
        || panel.set.zip(extra.set).is_some_and(|(a, b)| a != b)
    {
        panel.main = None;
        panel.stats.clear();
        return false;
    }
    // A crop can recover the slot label without establishing that the
    // action buttons belong to the character's switch list.
    panel.slot = panel.slot.or(extra.slot);
    panel.main = panel.main.or(extra.main);
    if let (Some(slot), Some(main)) = (panel.slot, panel.main)
        && !words.mains[main].2.contains(&slot)
    {
        panel.main = None;
        panel.stats.clear();
        return false;
    }
    panel.set = panel.set.or(extra.set);
    for i in extra.stats {
        if panel.stats.contains(&i) {
            continue;
        }
        let [key, value] = &words.stats[i];
        if panel.stats.len() >= 4
            || panel.stats.iter().any(|&j| {
                let [other, number] = &words.stats[j];
                key == other && value.ends_with('%') == number.ends_with('%')
            })
        {
            panel.stats.clear();
            return false;
        }
        panel.stats.push(i);
    }
    panel.stats.sort_unstable();
    true
}

pub(super) fn read_list(
    frame: &Frame,
    words: &Vocabulary,
    english: bool,
) -> Result<(Panel, Vec<Line>), Error> {
    let mut lines = artifacts::recognize(frame, english).map_err(|_| Error::Ocr)?;
    let mut panel = read(&lines, words);
    let action = |matches: fn(&str) -> bool| {
        lines.iter().any(|line| {
            line.x > 0.60 && line.y > 0.80 && line.y < 0.98 && matches(&clean(&line.text))
        })
    };
    if panel.needs_detail()
        && (panel.list
            || (panel.slot.is_none() && panel.view != View::Inventory && action(list_action)))
    {
        // The slot can be missing from the first pass. Still require the
        // original frame's menu, inventory and action checks for a list.
        // Dim rolls and highlighted rolls need different contrast.
        for bright in [false, true] {
            let labels = crop::detail(frame, english, bright);
            let extra = read_detail(&labels, words, panel.slot);
            if panel.slot.is_none() && extra.slot.is_some() {
                let full = read_detail(&lines, words, extra.slot);
                if full.slot.is_none() {
                    break;
                }
                panel.view = full.view;
                panel.character = full.character;
                panel.list = full.list;
                panel.main = panel.main.or(full.main);
            }
            if !merge_detail(&mut panel, extra, words) || !panel.needs_detail() {
                break;
            }
        }
    }
    if panel.list
        && panel.view == View::Artifact
        && panel.character.is_none()
        && action(remove_action)
    {
        lines.extend(crop::wearer(frame, english));
        panel.character = worn_character(&lines, words);
    }
    Ok((panel, lines))
}

// Isolate the gold title from the changing inventory grid when full-frame
// OCR misses it. Never infer this page from an artifact detail alone.
fn salvage_header(frame: &Frame, english: bool) -> bool {
    let lines = crop::labels(frame, english, 6..33, 1..8, 1980., |r, g, b| {
        r.min(g).saturating_sub(b).min(g.saturating_sub(105))
    });
    salvage_title(&lines.iter().map(|l| clean(&l.text)).collect::<String>())
}

pub(super) fn recognize_panel(
    frame: &Frame,
    words: &Vocabulary,
    english: bool,
    preview: bool,
) -> Result<Panel, Error> {
    let (mut panel, mut lines) = read_list(frame, words, english)?;
    if panel.view == View::Salvage
        || (!panel.list
            && matches!(panel.view, View::Artifact | View::Unknown)
            && salvage_header(frame, english))
    {
        // The detail card has dark rolls on a light background. Keep the
        // two-piece and four-piece descriptions out of the stat vocabulary.
        let detail: Vec<_> = lines
            .iter()
            .filter(|l| l.x > 0.69 && l.y < 0.625)
            .map(|l| Line {
                x: l.x,
                y: l.y,
                text: l.text.clone(),
            })
            .collect();
        panel = read_detail(&detail, words, None);
        if panel.needs_detail() {
            let labels = crop::labels(frame, english, 70..98, 43..62, 1980., |r, g, b| {
                184_u8.saturating_sub(r.min(g).min(b))
            });
            let extra = read_detail(&labels, words, panel.slot);
            merge_detail(&mut panel, extra, words);
        }
        panel.view = View::Salvage;
        panel.character = None;
        panel.list = false;
        panel.size = [frame.width, frame.height];
        return Ok(panel);
    }
    if !panel.list && panel.view != View::Inventory && upgrade::detect(&lines, words) {
        panel = upgrade::read(frame, &lines, words, english);
        panel.size = [frame.width, frame.height];
        return Ok(panel);
    }
    if !panel.list && panel.view == View::Artifact && panel.needs_detail() {
        retry_detail(frame, words, english, &mut panel);
    }
    if panel.character.is_none()
        && !panel.list
        && !matches!(panel.view, View::Artifact | View::Inventory | View::Salvage)
    {
        lines.extend(crop::header(frame, english));
        panel = read(&lines, words);
        if panel.view == View::Character
            && panel.character.is_none()
            && let Ok(extra) = artifacts::recognize(&text_crop(frame, 0, 38, 13), english)
        {
            lines.extend(extra.into_iter().map(|line| Line {
                x: line.x * 0.38,
                y: line.y * 0.13,
                text: line.text,
            }));
            panel = read(&lines, words);
        }
    }
    panel.size = [frame.width, frame.height];
    standby::classify(&mut panel, &lines);
    if panel.list || (preview && panel.view == View::Artifact) {
        panel.selection(&Grid::find(frame), frame);
    }
    Ok(panel)
}

#[tauri::command]
pub async fn read_enhancement_panel(
    window: tauri::WebviewWindow,
    words: Vocabulary,
    english: bool,
    preview: bool,
    full_frame: Option<bool>,
    delay_ms: u32,
    standby: Option<bool>,
) -> Result<Option<Panel>, Error> {
    if window.label() != "main" {
        return Err(Error::Blocked);
    }
    // The main WebView's timers are throttled while the player is in game.
    if delay_ms > 0 {
        tokio::time::sleep(std::time::Duration::from_millis(u64::from(
            delay_ms.min(3000),
        )))
        .await;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let game = match artifacts::foreground() {
            Ok(window) => window,
            Err(Error::NoGame) => return Ok(None),
            Err(error) => return Err(error),
        };
        let frame = artifacts::capture(&game)?;
        if standby == Some(true)
            && !preview
            && let Some(panel) = standby::probe(&frame, &words, english)?
        {
            return Ok((artifacts::foreground().ok().as_ref() == Some(&game)).then_some(panel));
        }
        let full = preview && full_frame == Some(true);
        let mut panel = match recognize_panel(&frame, &words, english, preview && !full) {
            Ok(panel) => panel,
            Err(Error::Ocr) if full => {
                let mut panel = read(&[], &words);
                panel.size = [frame.width, frame.height];
                panel
            }
            Err(error) => return Err(error),
        };
        if full {
            panel.preview = Some(preview::client(&frame));
        } else if preview && panel.can_preview() {
            panel.preview = Some(preview::list(&frame));
        }
        if artifacts::foreground().ok().as_ref() != Some(&game) {
            return Ok(None);
        }
        Ok(Some(panel))
    })
    .await
    .map_err(|_| Error::Capture)?
}

#[cfg(test)]
mod tests;
