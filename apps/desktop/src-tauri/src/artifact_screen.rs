// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! An artifact can be equipped only when its character, slot, set,
//! main stat and every substat are readable on the game screen.

mod grid;
mod preview;

pub mod panel;
mod review;
pub mod survey;

use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::win::artifacts;
use review::Review;

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Error {
    NoGame,
    Size,
    Capture,
    Ocr,
    Changed,
    Blocked,
    Busy,
}

pub(crate) struct Frame {
    pub pixels: Vec<u8>,
    pub width: usize,
    pub height: usize,
}
pub(crate) struct Line {
    pub text: String,
    pub x: f32,
    pub y: f32,
}

#[derive(Clone, Deserialize, PartialEq, Eq)]
pub struct Target {
    character: String,
    slot: String,
    set: String,
    main: [String; 2],
    substats: Vec<[String; 2]>,
}

#[derive(Serialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Match {
    NoPanel,
    Bag,
    WrongCharacter,
    Incomplete,
    NoButton,
    Ready,
    Clicked,
}

#[derive(Serialize)]
pub struct Inspection {
    status: Match,
    index: Option<usize>,
}

pub(crate) fn clean(value: &str) -> String {
    let mut text: String = value
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '\u{2022}')
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            '\u{ff10}'..='\u{ff19}' => char::from(b'0' + (c as u32 - 0xff10) as u8),
            '\u{ff0b}' => '+',
            '\u{ff05}' => '%',
            '\u{ff0e}' => '.',
            '\u{ff0c}' | '\u{b7}' => ',',
            '\u{ff0f}' => '/',
            _ => c,
        })
        .collect();
    if let Some((prefix, tail)) = text.rsplit_once(',')
        && prefix.ends_with(|c: char| c.is_ascii_digit())
    {
        if tail.len() == 2 && tail.starts_with(|c: char| c.is_ascii_digit()) && tail.ends_with('%')
        {
            text = format!("{prefix}.{tail}");
        } else if tail.len() == 3 && tail.bytes().all(|b| b.is_ascii_digit()) {
            text = format!("{prefix}{tail}");
        }
    }
    // Windows OCR sometimes renders a percent sign after a decimal as "0/0".
    if let Some(prefix) = text.strip_suffix("0/0")
        && prefix.ends_with(|c: char| c.is_ascii_digit())
        && prefix.contains('.')
    {
        text.truncate(prefix.len());
        text.push('%');
    }
    text
}

fn has_stat(panel: &str, pair: &[String; 2], sub: bool) -> bool {
    let [name, value] = pair.each_ref().map(|item| clean(item));
    if name.is_empty() || value.is_empty() {
        return false;
    }
    let sign = if sub { "+" } else { "" };
    let needle = format!("{name}{sign}{value}");
    panel.match_indices(&needle).any(|(i, _)| {
        !panel[i + needle.len()..]
            .starts_with(|c: char| c.is_ascii_digit() || matches!(c, '.' | ',' | '%' | '/'))
    })
}

fn button(value: &str) -> bool {
    matches!(
        value,
        "equip" | "switch" | "\u{88c5}\u{5907}" | "\u{66f4}\u{6362}"
    )
}

fn inspect(lines: &[Line], targets: &[Target]) -> (Inspection, Option<(f32, f32)>) {
    let mut panel = String::new();
    let mut labels = Vec::new();
    let mut buttons = Vec::new();
    for line in lines {
        let value = clean(&line.text);
        if line.x < 0.55 && line.y < 0.30 {
            if matches!(value.as_str(), "inventory" | "\u{80cc}\u{5305}") {
                return (
                    Inspection {
                        status: Match::Bag,
                        index: None,
                    },
                    None,
                );
            }
            labels.push(value.clone());
        }
        if line.x >= 0.55 {
            if line.y > 0.80 && line.y < 0.97 && button(&value) {
                buttons.push((line.x, line.y));
            }
            panel.push_str(&value);
        }
    }
    let mut status = Match::NoPanel;
    let mut matched = Vec::new();
    for (index, target) in targets.iter().enumerate() {
        let slot = clean(&target.slot);
        let set = clean(&target.set);
        if slot.is_empty() || set.is_empty() || !panel.contains(&slot) || !panel.contains(&set) {
            continue;
        }
        status = Match::Incomplete;
        if !(3..=4).contains(&target.substats.len())
            || !has_stat(&panel, &target.main, false)
            || !target
                .substats
                .iter()
                .all(|pair| has_stat(&panel, pair, true))
        {
            continue;
        }
        matched.push(index);
    }
    let index = if let [i] = &matched[..] {
        Some(*i)
    } else {
        None
    };
    if let Some(i) = index {
        let name = clean(&targets[i].character);
        status = if name.is_empty()
            || !labels.iter().any(|label| {
                label == &name || label.rsplit_once('/').is_some_and(|(_, part)| part == name)
            }) {
            Match::WrongCharacter
        } else if buttons.len() != 1 {
            Match::NoButton
        } else {
            Match::Ready
        };
    }
    let point = if status == Match::Ready {
        buttons.first().copied()
    } else {
        None
    };
    (Inspection { status, index }, point)
}

fn read(
    window: &artifacts::Window,
    targets: &[Target],
    english: bool,
) -> Result<(Inspection, Option<(f32, f32)>), Error> {
    let frame = artifacts::capture(window)?;
    let lines = artifacts::recognize(&frame, english).map_err(|_| Error::Ocr)?;
    Ok(inspect(&lines, targets))
}

#[tauri::command]
pub fn cancel_artifact_inspection() {
    review::cancel();
}

#[tauri::command]
pub async fn inspect_artifact(
    app: tauri::AppHandle,
    targets: Vec<Target>,
    english: bool,
    apply: Option<usize>,
    login_at: Option<u64>,
) -> Result<Inspection, Error> {
    if targets.is_empty() || targets.len() > 5 {
        return Err(Error::Changed);
    }
    let generation = review::generation();
    tauri::async_runtime::spawn_blocking(move || {
        let mut last = review::LAST.try_lock().map_err(|_| Error::Busy)?;
        let prior = last.take();
        if let Some(index) = apply {
            prior
                .as_ref()
                .ok_or(Error::Changed)?
                .check(&targets, index, login_at, english)?;
        }
        std::thread::sleep(Duration::from_secs(3));
        if generation != review::generation() {
            return Err(Error::Changed);
        }
        let window = artifacts::foreground()?;
        let (first, point) = read(&window, &targets, english)?;
        if generation != review::generation() {
            return Err(Error::Changed);
        }
        let Some(index) = apply else {
            if let (Some(index), Some(point), Some(login)) = (first.index, point, login_at)
                && review::login(&app) == Some(login)
                && generation == review::generation()
            {
                *last = Some(Review {
                    at: Instant::now(),
                    login,
                    index,
                    target: targets[index].clone(),
                    english,
                    pid: window.pid,
                    point,
                });
            }
            return Ok(first);
        };
        let approved = prior.ok_or(Error::Changed)?;
        if window.pid != approved.pid || first.index != Some(index) || point != Some(approved.point)
        {
            return Err(Error::Changed);
        }
        let (mut checked, button) = read(&window, &targets, english)?;
        if checked.index != Some(index) || button != point || generation != review::generation() {
            return Err(Error::Changed);
        }
        approved.check(&targets, index, review::login(&app), english)?;
        artifacts::click(&window, approved.point)?;
        // Only the next synchronized inventory can confirm the change.
        checked.status = Match::Clicked;
        Ok(checked)
    })
    .await
    .map_err(|_| Error::Capture)?
}

#[cfg(test)]
mod tests;
