// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Where the game's controls are, as fractions of its client area, read off
//! the game at 1920 × 1080: the same on any 16:9 window.

/// The bag's artifact grid and the lock in the details beside it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bag {
    pub columns: u32,
    /// The middle of the top left cell, with the list at its top.
    pub first: (f64, f64),
    /// From one cell's middle to the next one's, across and down.
    pub step: (f64, f64),
    pub lock: (f64, f64),
    /// How far one wheel notch scrolls the list. The game takes every notch,
    /// however fast they come, and one at a time whatever the wheel's delta.
    pub notch: f64,
    /// Heights between which a cell's middle is on the cell in view.
    pub view: (f64, f64),
    /// The height of the last row's middle with the list at its end.
    pub end: f64,
    pub bar: Bar,
    /// The bag's artifact tab, in the row of tabs at its top.
    pub tab: (f64, f64),
    /// The "show 5-star artifacts in order of acquisition" switch.
    pub in_order: (f64, f64),
}

/// The scrollbar beside the grid.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bar {
    /// Down its middle.
    pub x: f64,
    /// The thumb's top with the list at its top.
    pub top: f64,
    /// The thumb's bottom with the list at its end.
    pub bottom: f64,
}

impl Bag {
    /// The middle of the cell at `row`, `column` of the list, with the list
    /// scrolled down by `scroll`.
    pub fn at(&self, row: i64, column: i64, scroll: f64) -> (f64, f64) {
        #[expect(
            clippy::cast_precision_loss,
            reason = "rows of a bag are a few hundred"
        )]
        let (row, column) = (row as f64, column as f64);
        (
            self.first.0 + column * self.step.0,
            self.first.1 + row * self.step.1 - scroll,
        )
    }

    /// How far the list scrolls down at most, with `rows` rows.
    pub fn max_scroll(&self, rows: i64) -> f64 {
        #[expect(
            clippy::cast_precision_loss,
            reason = "rows of a bag are a few hundred"
        )]
        let last = (rows - 1) as f64;
        (last * self.step.1 - (self.end - self.first.1)).max(0.0)
    }

    pub const SIXTEEN_NINE: Self = Self {
        columns: 8,
        first: (0.0932, 0.226),
        step: (0.0762, 175.2 / 1080.0),
        lock: (0.8833, 0.4093),
        notch: 18.0 / 1080.0,
        view: (0.2, 0.82),
        end: 0.7332,
        bar: Bar {
            x: 1288.0 / 1920.0,
            top: 179.0 / 1080.0,
            bottom: 919.0 / 1080.0,
        },
        tab: (672.0 / 1920.0, 47.0 / 1080.0),
        in_order: (1236.0 / 1920.0, 142.0 / 1080.0),
    };

    #[cfg(test)]
    pub const TEST: Self = Self {
        columns: 8,
        first: (0.1, 0.2),
        step: (0.05, 0.12),
        lock: (0.9, 0.5),
        notch: 0.017,
        view: (0.18, 0.6),
        end: 0.56,
        bar: Bar {
            x: 0.95,
            top: 0.18,
            bottom: 0.6,
        },
        tab: (0.35, 0.04),
        in_order: (0.64, 0.13),
    };
}
