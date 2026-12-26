// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Read the Agent screen without input. Only vocabulary indices, display values and
//! slot numbers cross the command boundary. A candidate's portrait identifies its
//! wearer, which can differ from the Agent whose equipment is being edited.

mod retry;
mod wheel;

use account::games::Game;
use serde::{Deserialize, Serialize};

use super::sync;
use crate::artifact_screen::{Error, Frame, Line, clean};
use crate::win::artifacts;

#[derive(Deserialize, Default)]
pub struct Vocabulary {
    agents: Vec<String>,
    sets: Vec<String>,
    labels: Vec<String>,
    icons: Vec<Vec<u8>>,
}

#[derive(Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum View {
    #[default]
    Unknown,
    Agent,
    Equipment,
    Disc,
}

#[derive(Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum Action {
    #[default]
    Unknown,
    Equipped,
    Candidate,
}

#[derive(Serialize)]
struct Stat {
    label: Option<usize>,
    value: f64,
    percent: bool,
}

#[derive(Default, Serialize)]
pub struct Panel {
    view: View,
    agent: Option<usize>,
    wheel: [Option<usize>; 6],
    bonuses: Vec<usize>,
    action: Action,
    set: Option<usize>,
    slot: Option<u8>,
    level: Option<u8>,
    cap: Option<u8>,
    main: Option<Stat>,
    stats: Vec<Stat>,
}

fn unique<T: Copy + Eq>(mut found: impl Iterator<Item = T>) -> Option<T> {
    let first = found.next()?;
    found.all(|other| other == first).then_some(first)
}

fn level(text: &str) -> Option<(Option<u8>, u8)> {
    let (left, right) = text.split_once('/')?;
    let cap = right
        .trim_matches(|c: char| !c.is_ascii_digit())
        .parse::<u8>()
        .ok()?;
    if !matches!(cap, 9 | 12 | 15) {
        return None;
    }
    let current = left
        .rsplit_once("\u{7b49}\u{7ea7}")
        .or_else(|| left.rsplit_once("lv"))
        .map_or(left, |(_, n)| n)
        .trim_matches(|c: char| !c.is_ascii_digit());
    // An extra glyph next to the slash must not turn +15 into +1.
    let number = current
        .parse::<u8>()
        .ok()
        .filter(|v| *v <= cap && current.len() <= 2);
    Some((number, cap))
}

fn number(raw: &str) -> Option<(f64, bool)> {
    let text = raw.trim_start_matches('+');
    let digits = text.strip_suffix('%').unwrap_or(text);
    if digits.len() > 7 || !digits.bytes().all(|c| c.is_ascii_digit() || c == b'.') {
        return None;
    }
    let value = digits.parse::<f64>().ok()?;
    (value > 0.0 && value <= 10000.0).then_some((value, text.ends_with('%')))
}

fn stat(lines: &[Line], labels: &[String], y: f32) -> Option<Stat> {
    let mut label = None;
    let mut reading = None;
    for line in lines
        .iter()
        .filter(|l| (l.y - y).abs() < 0.019 && (0.313..0.515).contains(&l.x))
    {
        let s = &line.text;
        // The orange "+2" beside the label is the number of upgrades, not the
        // displayed value. Some OCR engines merge all three columns.
        let found = unique(labels.iter().enumerate().filter_map(|(i, name)| {
            let tail = s.strip_prefix(&clean(name))?;
            (tail.is_empty()
                || tail.starts_with('+')
                || tail.starts_with(|c: char| c.is_ascii_digit()))
            .then_some((i, tail))
        }));
        let value = if let Some((key, tail)) = found {
            if label.is_some_and(|old| old != key) {
                return None;
            }
            label = Some(key);
            if let Some(boost) = tail.strip_prefix('+') {
                boost.get(1..).and_then(number)
            } else {
                number(tail)
            }
        } else if line.x > 0.447 {
            number(s)
        } else {
            None
        };
        if let Some(v) = value {
            if reading.is_some_and(|old| old != v) {
                return None;
            }
            reading = Some(v);
        }
    }
    let (value, percent) = reading?;
    Some(Stat {
        label,
        value,
        percent,
    })
}

fn action(lines: &[Line]) -> Action {
    let mut result = Action::Unknown;
    // Exclude the adjacent "Unequip All" button and the status of the previous wearer.
    for l in lines
        .iter()
        .filter(|l| (0.713..0.832).contains(&l.x) && (0.918..0.98).contains(&l.y))
    {
        let found = match l.text.as_str() {
            "unequip" | "remove" | "\u{5378}\u{4e0b}" => Action::Equipped,
            "equip" | "switch" | "replace" | "\u{88c5}\u{5907}" | "\u{66f4}\u{6362}"
            | "\u{66ff}\u{6362}" => Action::Candidate,
            _ => continue,
        };
        if result != Action::Unknown && result != found {
            return Action::Unknown;
        }
        result = found;
    }
    result
}

fn interpret(
    mut lines: Vec<Line>,
    words: &Vocabulary,
    wheel: [Option<usize>; 6],
    active: Option<u8>,
) -> Panel {
    for line in &mut lines {
        line.text = clean(&line.text);
    }
    let header = |l: &&Line| (0.312..0.518).contains(&l.x) && (0.101..0.159).contains(&l.y);
    let titles = lines.iter().filter(header);
    let mut named = Vec::new();
    let mut positions = Vec::new();
    for (index, name) in words.sets.iter().enumerate() {
        let name = clean(name);
        if name.is_empty() {
            continue;
        }
        for line in titles.clone() {
            if let Some(tail) = line.text.strip_prefix(&name) {
                named.push(index);
                if let Ok(n @ 1..=6) = tail
                    .trim_matches(|c: char| !c.is_ascii_digit())
                    .parse::<u8>()
                {
                    positions.push(n);
                }
            }
        }
        // Set names repeat below the last substat, including on unenhanced discs.
        if lines
            .iter()
            .any(|l| (0.313..0.514).contains(&l.x) && (0.51..0.62).contains(&l.y) && l.text == name)
        {
            named.push(index);
        }
    }
    let slot = unique(positions.into_iter().chain(active));
    let set = unique(named.into_iter());
    let (current, cap) = unique(
        lines
            .iter()
            .filter(|l| (0.321..0.485).contains(&l.x) && (0.16..0.209).contains(&l.y))
            .filter_map(|l| level(&l.text)),
    )
    .unzip();
    let main = stat(&lines, &words.labels, retry::ROWS[0]);
    let stats: Vec<_> = retry::ROWS[1..]
        .iter()
        .filter_map(|&y| stat(&lines, &words.labels, y))
        .collect();
    let sockets = lines
        .iter()
        .filter(|l| {
            l.x > 0.54
                && [0.373, 0.578, 0.782]
                    .iter()
                    .any(|y| (l.y - y).abs() < 0.022)
                && level(&l.text).is_some()
        })
        .count();
    let visible = sockets >= 2 || wheel.iter().flatten().count() >= 4;
    if (set.is_some() || active.is_some()) && (cap.is_some() || main.is_some() || stats.len() >= 2)
    {
        return Panel {
            view: View::Disc,
            set,
            slot,
            level: current.flatten(),
            cap,
            main,
            stats,
            action: if visible || active.is_some() {
                action(&lines)
            } else {
                Action::Unknown
            },
            wheel: if visible { wheel } else { [None; 6] },
            ..Panel::default()
        };
    }
    if visible {
        let bonuses = words
            .sets
            .iter()
            .enumerate()
            .filter_map(|(i, set)| {
                let set = clean(set);
                lines
                    .iter()
                    .any(|l| {
                        l.x < 0.40
                            && (0.12..0.61).contains(&l.y)
                            && !set.is_empty()
                            && l.text == set
                    })
                    .then_some(i)
            })
            .take(3)
            .collect();
        return Panel {
            view: View::Equipment,
            wheel,
            bonuses,
            ..Panel::default()
        };
    }
    let agent = unique(words.agents.iter().enumerate().filter_map(|(i, name)| {
        let name = clean(name);
        lines
            .iter()
            .any(|l| {
                (0.53..0.81).contains(&l.x)
                    && (0.239..0.327).contains(&l.y)
                    && !name.is_empty()
                    && l.text == name
            })
            .then_some(i)
    }));
    if agent.is_some()
        && lines
            .iter()
            .any(|l| l.x > 0.52 && (0.40..0.48).contains(&l.y) && l.text.contains('/'))
    {
        return Panel {
            view: View::Agent,
            agent,
            ..Panel::default()
        };
    }
    Panel::default()
}

fn read(frame: &Frame, words: &Vocabulary, english: bool) -> Result<Panel, Error> {
    let (wheel, active) = wheel::read(frame, &words.icons);
    if active.is_some()
        && let Ok(lines) = detail_lines(frame, english)
    {
        let panel = parse(frame, words, english, lines, wheel, active);
        if panel.complete_detail() {
            return Ok(panel);
        }
    }
    let lines = artifacts::recognize(frame, english).map_err(|_| Error::Ocr)?;
    Ok(parse(frame, words, english, lines, wheel, active))
}

impl Panel {
    fn complete_detail(&self) -> bool {
        self.set.is_some()
            && self.slot.is_some()
            && self.main.is_some()
            && self.cap.is_some()
            && self.level.is_some()
            && (self.stats.len() == 4
                || (self.stats.len() == 3
                    && self.level.is_some_and(|n| n < 3)
                    && self.stats.iter().all(|s| s.label.is_some())
                    && (self.slot.is_some_and(|s| s <= 3)
                        || self.main.as_ref().is_some_and(|s| s.label.is_some()))))
    }
}

// Once a socket is highlighted the inventory grid, animated W-Engine and
// other sockets are irrelevant to OCR. Append just the single-disc action.
fn detail_lines(frame: &Frame, english: bool) -> Result<Vec<Line>, Error> {
    let left = frame.width * 30 / 100;
    let top = frame.height * 9 / 100;
    let width = frame.width * 23 / 100;
    let detail = frame.height * 54 / 100;
    let action_x = frame.width * 66 / 100;
    let action_y = frame.height * 91 / 100;
    let height = detail + frame.height * 8 / 100;
    let mut pixels = Vec::with_capacity(width * height * 4);
    for row in 0..height {
        let (x, y) = if row < detail {
            (left, top + row)
        } else {
            (action_x, action_y + row - detail)
        };
        let start = (y * frame.width + x) * 4;
        pixels.extend_from_slice(&frame.pixels[start..start + width * 4]);
    }
    let crop = Frame {
        width,
        height,
        pixels,
    };
    let mut lines = artifacts::recognize(&crop, english).map_err(|_| Error::Ocr)?;
    for line in &mut lines {
        let y = line.y * height as f32;
        let (x0, y0) = if y < detail as f32 {
            (left, top)
        } else {
            (action_x, action_y - detail)
        };
        line.x = (x0 as f32 + line.x * width as f32) / frame.width as f32;
        line.y = (y0 as f32 + y) / frame.height as f32;
    }
    Ok(lines)
}

fn parse(
    frame: &Frame,
    words: &Vocabulary,
    english: bool,
    mut lines: Vec<Line>,
    wheel: [Option<usize>; 6],
    active: Option<u8>,
) -> Panel {
    if active.is_some()
        || lines.iter().any(|l| {
            (0.32..0.49).contains(&l.x)
                && (l.y - 0.183).abs() < 0.023
                && level(&clean(&l.text)).is_some()
        })
    {
        for line in &mut lines {
            line.text = clean(&line.text);
        }
        let mut missing_labels = false;
        for y in retry::ROWS {
            let reading = stat(&lines, &words.labels, y);
            missing_labels |= reading.as_ref().is_none_or(|stat| stat.label.is_none());
            if reading.is_none()
                && let Some(line) = retry::row(frame, english, 0.476, y, 0.061)
            {
                lines.push(line);
            }
        }
        if !english && missing_labels {
            lines.extend(retry::labels(frame, &words.labels));
        }
        if action(&lines) == Action::Unknown
            && let Some(line) = retry::button(frame, english)
        {
            lines.push(line);
        }
    }
    interpret(lines, words, wheel, active)
}

#[tauri::command]
pub async fn read_disc_panel(
    window: tauri::WebviewWindow,
    words: Vocabulary,
    english: bool,
    delay_ms: u32,
) -> Result<Option<Panel>, Error> {
    if window.label() != "main"
        || words.sets.len() > 128
        || words.agents.len() > 256
        || words.labels.len() > 64
        || (!words.icons.is_empty() && words.icons.len() != words.sets.len())
    {
        return Err(Error::Blocked);
    }
    // WebView timers can be throttled while the game covers the main window.
    // Delay here so a confirmation read can also start without an extra tick.
    if delay_ms > 0 {
        tokio::time::sleep(std::time::Duration::from_millis(u64::from(
            delay_ms.min(500),
        )))
        .await;
    }
    tauri::async_runtime::spawn_blocking(move || {
        let process = sync::process(Game::Zzz);
        let game = match artifacts::foreground_process(process) {
            Ok(window) => window,
            Err(Error::NoGame) => return Ok(None),
            Err(error) => return Err(error),
        };
        let frame = artifacts::disc_frame(&game)?;
        let panel = read(&frame, &words, english)?;
        Ok((artifacts::foreground_process(process).ok().as_ref() == Some(&game)).then_some(panel))
    })
    .await
    .map_err(|_| Error::Capture)?
}

#[cfg(test)]
mod tests;
