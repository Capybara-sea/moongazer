// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Read the grid geometry and the selection border. The art and digits
//! inside a card provide no information about the identity of its item.

use super::Frame;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct Tile {
    pub x: usize,
    pub y: usize,
    pub width: usize,
    pub height: usize,
    pub selected: bool,
}

impl Tile {
    pub fn rect(self, frame: &Frame) -> [f32; 4] {
        [
            self.x as f32 / frame.width as f32,
            self.y as f32 / frame.height as f32,
            self.width as f32 / frame.width as f32,
            self.height as f32 / frame.height as f32,
        ]
    }

    pub fn same_place(self, other: Self) -> bool {
        // Selecting a tile expands the game's white outline.
        let tolerance = self.width / 8;
        self.x.abs_diff(other.x) <= tolerance
            && self.y.abs_diff(other.y) <= tolerance
            && self.width.abs_diff(other.width) <= tolerance
            && self.height.abs_diff(other.height) <= tolerance
    }

    pub fn center(self, frame: &Frame) -> (f32, f32) {
        let [x, y, w, h] = self.rect(frame);
        (x + w * 0.5, y + h * 0.5)
    }
}

fn rgb(frame: &Frame, x: usize, y: usize) -> [u8; 3] {
    let i = (y * frame.width + x) * 4;
    [frame.pixels[i + 2], frame.pixels[i + 1], frame.pixels[i]]
}

fn cream([r, g, b]: [u8; 3]) -> bool {
    r >= 205 && g >= 194 && b >= 175 && r.abs_diff(g) <= 24 && r.abs_diff(b) < 52
}

fn outline(frame: &Frame, edge: usize, top: usize, width: usize, left: bool) -> bool {
    let margin = width / 13;
    (edge.saturating_sub(margin)..=(edge + margin).min(frame.width - 1)).any(|x| {
        (2..10)
            .filter(|i| {
                // A translucent outline takes on the background tint.
                // Compare each side against the adjacent gutter.
                let y = top + i * width / 10;
                let outside = if left {
                    x.saturating_sub(margin)
                } else {
                    (x + margin).min(frame.width - 1)
                };
                let [r, g, b] = rgb(frame, x, y);
                let [ro, go, bo] = rgb(frame, outside, y);
                let bright = u16::from(r) + u16::from(g) + u16::from(b);
                let back = u16::from(ro) + u16::from(go) + u16::from(bo);
                r.min(g).min(b) >= 120 && bright >= 540 && bright > back + 110
            })
            .count()
            >= 7
    })
}

fn measure(frame: &Frame, start: usize, end: usize, bottom: usize) -> Option<Tile> {
    let span = end - start;
    let h = frame.height;
    if !(h * 7 / 100..=h * 15 / 100).contains(&span) {
        return None;
    }
    // Corners are rounded. Recover both sides in the middle of the strip,
    // away from the digits and from the selection border.
    let stripe = bottom - span / 10;
    let mut x = start + span / 7;
    let mut right = end - span / 7;
    if !cream(rgb(frame, x, stripe)) || !cream(rgb(frame, right, stripe)) {
        return None;
    }
    while x > 0 && cream(rgb(frame, x - 1, stripe)) {
        x -= 1;
    }
    while right < frame.width && cream(rgb(frame, right, stripe)) {
        right += 1;
    }
    let width = right - x;
    if !(h * 75 / 1000..=h * 15 / 100).contains(&width) || right > frame.width * 44 / 100 {
        return None;
    }
    let mut base = bottom;
    let sample = x + width / 6;
    while base < frame.height && base < bottom + width / 18 && cream(rgb(frame, sample, base)) {
        base += 1;
    }
    if !cream(rgb(frame, sample, base - width / 20)) || !cream(rgb(frame, sample, base - 2)) {
        return None;
    }
    let height = width * 121 / 100;
    let y = base.checked_sub(height)?;
    let selected = outline(frame, x, y, width, true) && outline(frame, right, y, width, false);
    if y < h / 12 || base > h * 91 / 100 {
        return None;
    }
    // The pale bottom strip has a distinct upper edge on both sides.
    // Exclude large solid controls without sampling the artwork or text.
    if [x + width / 8, right - width / 8]
        .into_iter()
        .any(|x| (22..=32).all(|i| cream(rgb(frame, x, base - width * i / 100))))
    {
        return None;
    }
    Some(Tile {
        x,
        y,
        width,
        height,
        selected,
    })
}

pub(super) fn tiles(frame: &Frame) -> Vec<Tile> {
    if frame.height < 450 || frame.width < 800 {
        return Vec::new();
    }
    let step = (frame.height / 540).max(1);
    // Bridge small gaps from background highlights, staying below
    // the spacing between neighboring cards.
    let gap = frame.height / 145;
    let mut tiles: Vec<Tile> = Vec::new();
    let stop = frame.width * 44 / 100;
    for y in (frame.height / 5..frame.height * 91 / 100).step_by(step) {
        let mut start = None;
        let mut end = 0;
        for x in (0..stop).step_by(step) {
            if cream(rgb(frame, x, y)) && !cream(rgb(frame, x, y + frame.height / 160)) {
                start.get_or_insert(x);
                end = x + step;
            } else if x > end + gap
                && let Some(left) = start.take()
                && let Some(tile) = measure(frame, left, end, y + 1)
                && !tiles.iter().any(|old| old.same_place(tile))
            {
                tiles.push(tile);
            }
        }
    }
    // Where the white outline touches the strip, its measured edges include
    // that outline. All cards in one inventory have the same underlying size.
    if let Some(width) = tiles.iter().find(|t| !t.selected).map(|t| t.width) {
        for tile in tiles
            .iter_mut()
            .filter(|t| t.selected && t.width > width && t.width < width + width / 7)
        {
            let inset = (tile.width - width) / 2;
            tile.x += inset;
            tile.y += tile.height - width * 121 / 100 - inset;
            tile.width = width;
            tile.height = width * 121 / 100;
        }
    }
    tiles.sort_by_key(|t| t.y);
    // Put the outlined card back into reading order within its row.
    let mut row = 0;
    while row < tiles.len() {
        let first = tiles[row];
        let n = tiles[row..].partition_point(|t| t.y <= first.y + first.height / 4);
        tiles[row..row + n].sort_by_key(|t| t.x);
        row += n;
    }
    tiles
}

pub(super) struct Grid {
    pub squares: Vec<Tile>,
}

impl Grid {
    pub fn find(frame: &Frame) -> Self {
        Self {
            squares: tiles(frame),
        }
    }

    // Only a regular grid justifies a click. The final row may be short.
    pub fn reviewable(&self) -> bool {
        if !(2..=24).contains(&self.squares.len()) {
            return false;
        }
        let first = self.squares[0];
        let w = first.width;
        let columns = self
            .squares
            .partition_point(|t| t.y.abs_diff(first.y) < w / 8);
        columns >= 2
            && self.squares.iter().enumerate().all(|(i, t)| {
                let col = i % columns;
                let row = i / columns;
                t.x.abs_diff(self.squares[col].x) < w / 8
                    && t.width.abs_diff(w) < w / 8
                    && t.y.abs_diff(self.squares[row * columns].y) < w / 8
                    && (col == 0
                        || (w..=w * 13 / 10).contains(&t.x.saturating_sub(self.squares[i - 1].x)))
                    && (row == 0
                        || (w * 12 / 10..=w * 15 / 10)
                            .contains(&t.y.saturating_sub(self.squares[i - columns].y)))
            })
    }

    pub fn active(&self) -> Option<usize> {
        let mut marked = self.squares.iter().enumerate().filter(|(_, t)| t.selected);
        let (index, _) = marked.next()?;
        marked.next().is_none().then_some(index)
    }
}

#[cfg(test)]
mod tests;
