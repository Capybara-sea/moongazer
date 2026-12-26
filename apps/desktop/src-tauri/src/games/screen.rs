// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Read one visible detail page. Only known catalog keys and typed numbers
//! leave the OCR step. The player reviews the list before saving it.

use std::time::Duration;

use account::games::{Game, inventory};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, State};

use super::{ImportError, Picked, Selections, preview, sync};
use crate::artifact_screen::{Error, Line, clean};
use crate::win::artifacts;

#[derive(Serialize)]
pub struct Reading {
    key: Option<String>,
    level: Option<u8>,
    stats: Vec<(String, f64)>,
}

fn read_level(s: &str, max: u8) -> Option<u8> {
    if max != 15 && s.starts_with('+') {
        return None;
    }
    let marked = ["lv.", "lv", "level", "\u{7b49}\u{7ea7}", "+"]
        .into_iter()
        .find_map(|prefix| s.strip_prefix(prefix));
    let value = marked.unwrap_or(s);
    let current = if let Some((current, cap)) = value.split_once('/') {
        let cap = cap.parse::<u8>().ok()?;
        if cap > max || current.parse::<u8>().ok()? > cap {
            return None;
        }
        current
    } else {
        marked?
    };
    current
        .parse()
        .ok()
        .filter(|n| *n <= max && (*n > 0 || max == 15))
}

fn read_stat(line: &str, labels: &[[String; 2]]) -> Option<(String, f64)> {
    for [key, label] in labels {
        let name = clean(label);
        if name.is_empty() {
            continue;
        }
        let Some(raw) = line.strip_prefix(&name) else {
            continue;
        };
        let raw = raw.strip_prefix('+').unwrap_or(raw);
        let value = raw.strip_suffix('%').unwrap_or(raw);
        if value.len() > 7 || !value.bytes().all(|c| c.is_ascii_digit() || c == b'.') {
            continue;
        }
        if let Ok(n) = value.parse::<f64>()
            && n > 0.0
        {
            let suffix = if raw.ends_with('%') { "_" } else { "" };
            return Some((format!("{key}{suffix}"), n));
        }
    }
    None
}

fn interpret(lines: &[Line], names: &[[String; 2]], labels: &[[String; 2]], max: u8) -> Reading {
    let mut words = Vec::new();
    let mut visible = lines.iter().filter(|l| l.y < 0.95).peekable();
    while let Some(line) = visible.next() {
        let mut word = clean(&line.text);
        // OCR may split a stat into its label and a right-aligned number.
        // A detached +8 must not be mistaken for a Relic's level.
        if labels.iter().any(|[_, label]| clean(label) == word)
            && let Some(next) = visible.peek()
            && next.x > line.x
            && (next.y - line.y).abs() < 0.01
        {
            let pair = format!("{word}{}", clean(&next.text));
            if read_stat(&pair, labels).is_some() {
                word = pair;
                visible.next();
            }
        }
        words.push(word);
    }
    let mut matches = names.iter().filter(|[_, name]| {
        let name = clean(name);
        !name.is_empty() && words.iter().any(|s| s == &name)
    });
    let key = matches
        .next()
        .map(|[id, _]| id.clone())
        .filter(|_| matches.next().is_none());
    let mut levels: Vec<_> = words.iter().filter_map(|s| read_level(s, max)).collect();
    levels.sort_unstable();
    levels.dedup();
    let stats = words
        .iter()
        .filter_map(|s| read_stat(s, labels))
        .take(5)
        .collect();
    Reading {
        key,
        level: if let [level] = levels[..] {
            Some(level)
        } else {
            None
        },
        stats,
    }
}

#[tauri::command]
pub async fn read_game_screen(
    game: Game,
    names: Vec<[String; 2]>,
    labels: Vec<[String; 2]>,
    english: bool,
) -> Result<Reading, Error> {
    let process = sync::process(game);
    let max = if !labels.is_empty() {
        15
    } else if game == Game::Hsr {
        80
    } else {
        60
    };
    tokio::time::sleep(Duration::from_secs(3)).await;
    tauri::async_runtime::spawn_blocking(move || {
        let frame = artifacts::game_frame(process)?;
        let lines = artifacts::recognize(&frame, english).map_err(|_| Error::Ocr)?;
        Ok(interpret(&lines, &names, &labels, max))
    })
    .await
    .map_err(|_| Error::Capture)?
}

#[tauri::command]
pub async fn export_game_scan(
    app: AppHandle,
    selections: State<'_, Selections>,
    game: Game,
    items: Vec<Value>,
) -> Result<Option<Picked>, ImportError> {
    let file = json!({"format":"Moongazer", "version":1, "game":game.key(), "items":items});
    inventory(game, &file).ok_or(ImportError::InvalidFile)?;
    let name = format!("moongazer-{}-scan.json", game.key());
    let Some(path) =
        crate::wishes::save_as(&app, &name, ("JSON", "json"), file.to_string().as_bytes())
            .map_err(|_| ImportError::Save)?
    else {
        return Ok(None);
    };
    preview(&selections, game, path.into()).map(Some)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_unambiguous_catalog_names_levels_and_stat_values_are_returned() {
        let line = |text: &str| Line {
            text: text.to_owned(),
            x: 0.7,
            y: 0.4,
        };
        let mut lines = vec![line("Test"), line("Lv. 30/60"), line("other")];
        let names = [["1".into(), "Test".into()], ["2".into(), "Demo".into()]];
        let result = interpret(&lines, &names, &[], 60);
        assert!(result.key.is_some() && result.level == Some(30));
        lines.extend([line("Demo"), line("Lv.40")]);
        let result = interpret(&lines, &names, &[], 60);
        assert!(result.key.is_none() && result.level.is_none());
        let labels = [["hp".into(), "HP".into()]];
        let result = interpret(
            &[line("+0"), line("HP +3.2%"), line("HP +17")],
            &[],
            &labels,
            15,
        );
        assert!(result.level == Some(0) && result.stats.len() == 2);
        assert!(result.stats[0].0 == "hp_" && result.stats[1].0 == "hp");
        let split = [
            line("+0"),
            line("HP"),
            Line {
                x: 0.9,
                ..line("+8")
            },
        ];
        let result = interpret(&split, &[], &labels, 15);
        assert!(result.level == Some(0) && result.stats.len() == 1);
        assert!(read_level("9/8", 15).is_none());
        assert!(read_level("20", 60).is_none());
        assert!(read_level("+7", 80).is_none());
        assert!(read_level("0/60", 60).is_none());
    }
}
