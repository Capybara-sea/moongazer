// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! One user-requested pass over complete visible tiles, in reading order.
//! Coordinates are derived from the current foreground client, never from IPC.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, WebviewWindow};

use super::grid::{Grid, Tile};
use super::panel::{self, Combination, Panel, Vocabulary};
use super::{Error, Frame, Target, review};
use crate::win::artifacts;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    words: Vocabulary,
    candidates: Vec<Combination>,
    target: Target,
    login_at: u64,
    expires: u64,
    english: bool,
}

#[derive(Serialize)]
pub struct Outcome {
    panels: Vec<Panel>,
    found: bool,
}

struct Page {
    grid: Grid,
    panel: Panel,
    selected: usize,
    found: bool,
    actions: [u8; 128],
}

// A transition away from the list can begin during OCR. The bottom-right
// action strip should still look the same immediately before selection.
fn action_strip(frame: &Frame) -> [u8; 128] {
    std::array::from_fn(|i| {
        let x = frame.width * (66 + i % 16 * 2) / 100;
        let y = frame.height * (82 + i / 16 * 2) / 100;
        frame.pixels[(y * frame.width + x) * 4 + 1]
    })
}

impl Page {
    fn same_layout(&self, squares: &[Tile]) -> bool {
        self.grid.squares.len() == squares.len()
            && self.grid.squares.iter().zip(squares).all(|(&a, &b)| {
                a.same_place(b)
                    && (a.selected != b.selected
                        || (a.x.abs_diff(b.x) <= 2 && a.y.abs_diff(b.y) <= 2))
            })
    }

    fn same_list(&self, next: &Self) -> bool {
        self.same_layout(&next.grid.squares)
    }

    fn agrees(&self, next: &Self) -> bool {
        self.same_list(next)
            && self.selected == next.selected
            && self.panel.detail() == next.panel.detail()
            && self.found == next.found
    }

    fn advanced(&self, next: &Self, index: usize) -> Result<bool, Error> {
        if !self.same_list(next) || (next.selected != index && next.selected != self.selected) {
            return Err(Error::Changed);
        }
        Ok(next.selected == index && next.panel.detail() != self.panel.detail())
    }

    fn pending(&self) -> Vec<usize> {
        (0..self.grid.squares.len())
            .filter(|&i| i != self.selected)
            .collect()
    }

    fn recheck(&self, frame: &Frame, index: usize) -> Result<Tile, Error> {
        let squares = super::grid::tiles(frame);
        let tile = *squares.get(index).ok_or(Error::Changed)?;
        if tile.selected
            || !self.same_layout(&squares)
            || squares
                .iter()
                .zip(&self.grid.squares)
                .any(|(a, b)| a.selected != b.selected)
            || self
                .actions
                .iter()
                .zip(action_strip(frame))
                .filter(|(a, b)| a.abs_diff(*b) > 35)
                .count()
                > 8
        {
            return Err(Error::Changed);
        }
        Ok(tile)
    }
}

struct Pass<'a> {
    app: &'a AppHandle,
    window: artifacts::Window,
    req: &'a Request,
    generation: u64,
    deadline: Instant,
}

impl Pass<'_> {
    fn check(&self) -> Result<(), Error> {
        if review::generation() != self.generation
            || Instant::now() >= self.deadline
            || review::login(self.app) != Some(self.req.login_at)
            || artifacts::foreground()? != self.window
        {
            return Err(Error::Changed);
        }
        artifacts::survey_cursor()?;
        Ok(())
    }

    fn page(&self) -> Result<Page, Error> {
        self.check()?;
        let frame = artifacts::capture(&self.window)?;
        let (mut panel, _) = panel::read_list(&frame, &self.req.words, self.req.english)?;
        let grid = Grid::find(&frame);
        panel.selection(&grid, &frame);
        if !panel.can_review(&self.req.words, &self.req.target) || !grid.reviewable() {
            return Err(Error::Changed);
        }
        let selected = grid.active().ok_or(Error::Changed)?;
        let active = panel.unique(&self.req.candidates).ok_or(Error::Changed)?;
        let found = panel.matches_target(&self.req.words, &self.req.target, active);
        self.check()?;
        Ok(Page {
            grid,
            panel,
            selected,
            found,
            actions: action_strip(&frame),
        })
    }

    fn select(&self, page: &Page, index: usize, cursor: (i32, i32)) -> Result<(i32, i32), Error> {
        self.check()?;
        let frame = artifacts::capture(&self.window)?;
        let tile = page.recheck(&frame, index)?;
        self.check()?;
        if artifacts::survey_cursor()? != cursor {
            return Err(Error::Changed);
        }
        artifacts::click(&self.window, tile.center(&frame))?;
        artifacts::survey_cursor()
    }

    fn after_selection(
        &self,
        before: &Page,
        index: usize,
        cursor: (i32, i32),
    ) -> Result<Page, Error> {
        // The white border can move before the detail text updates. Wait
        // for both signals, otherwise no subsequent click is justified.
        for _ in 0..4 {
            for _ in 0..6 {
                std::thread::sleep(Duration::from_millis(25));
                if review::generation() != self.generation || artifacts::survey_cursor()? != cursor
                {
                    return Err(Error::Changed);
                }
            }
            let next = self.page()?;
            if artifacts::survey_cursor()? != cursor {
                return Err(Error::Changed);
            }
            if before.advanced(&next, index)? {
                return Ok(next);
            }
        }
        Err(Error::Changed)
    }

    fn run(&self) -> Result<Outcome, Error> {
        let mut cursor = artifacts::survey_cursor()?;
        let mut page = self.page()?;
        let mut panels = Vec::new();
        let mut pending = page.pending().into_iter();
        loop {
            let confirmed = self.page()?;
            if !page.agrees(&confirmed)
                || artifacts::survey_cursor()? != cursor
                || panels
                    .iter()
                    .any(|p: &Panel| p.detail() == confirmed.panel.detail())
            {
                return Err(Error::Changed);
            }
            panels.push(page.panel);
            let Some(index) = pending.next().filter(|_| !confirmed.found) else {
                return Ok(Outcome {
                    panels,
                    found: confirmed.found,
                });
            };
            cursor = self.select(&confirmed, index, cursor)?;
            page = self.after_selection(&confirmed, index, cursor)?;
        }
    }
}

#[tauri::command]
pub async fn check_artifact_tiles(
    app: AppHandle,
    window: WebviewWindow,
    request: Request,
) -> Result<Outcome, Error> {
    if window.label() != "main"
        || request.candidates.is_empty()
        || request.target.main[0].is_empty()
        || !(3..=4).contains(&request.target.substats.len())
    {
        return Err(Error::Blocked);
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| Error::Changed)?
        .as_millis();
    let remaining = u128::from(request.expires).saturating_sub(now).min(20_000);
    if remaining == 0 {
        return Err(Error::Changed);
    }
    let deadline = Instant::now() + Duration::from_millis(remaining as u64);
    let generation = review::generation();
    tauri::async_runtime::spawn_blocking(move || {
        let mut last = review::LAST.try_lock().map_err(|_| Error::Busy)?;
        *last = None;
        let pass = Pass {
            app: &app,
            window: artifacts::foreground()?,
            req: &request,
            generation,
            deadline,
        };
        pass.run()
    })
    .await
    .map_err(|_| Error::Capture)?
}

#[cfg(test)]
mod tests;
