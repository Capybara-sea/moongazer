// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Locking and unlocking 5-star artifacts in the bag. With "show 5-star
//! artifacts in order of acquisition" on and no filter, the game lists them
//! newest first, which is their guids from the highest down: where one is
//! follows from the guids the account holds. A click on its cell and one on
//! the lock in the details beside it, and the game's reply names the artifact
//! locked and how. Another one than meant tells the cell's real place (new
//! drops and an inexact scroll move them): its lock is clicked back and the
//! next try goes by that place.

use std::collections::HashMap;
use std::time::Duration;

use super::layout::Bag;
use super::screen::Screen;

/// How long the game gets to confirm a lock: it answers within some 60 ms.
const REPLY_WAIT: Duration = Duration::from_millis(1500);
/// For the details beside the grid to show the cell clicked.
const SELECT_WAIT: Duration = Duration::from_millis(250);
/// For the grid to come to rest after a scroll.
const SCROLL_WAIT: Duration = Duration::from_millis(400);
/// Tries for one artifact: the first, and corrections.
const TRIES: usize = 4;
/// How far the thumb may be from the top of its bar with the list at its top.
const AT_TOP: f64 = 3.0 / 1080.0;
/// For the bag to open.
const OPEN_WAIT: Duration = Duration::from_millis(1200);
/// For a tab or a switch to change what the bag shows.
const TAB_WAIT: Duration = Duration::from_millis(700);
/// For Esc to close what it closes.
const BACK_WAIT: Duration = Duration::from_millis(900);
/// Rounds of getting to the bag's artifacts: each page deep in the menus
/// takes an Esc, the world the bag's key.
const ROUNDS: usize = 8;

/// What ends the actions before they are done, besides the game's answers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stop {
    /// The user moved the mouse, or pressed the right button or Esc.
    User,
    /// The game's window is no longer in front, or moved.
    Window,
    /// Windows took no input.
    Input,
    /// The user asked Moongazer to stop.
    Cancelled,
}

/// The game as the actions see it.
pub trait Game {
    /// Clicks at a point given as fractions of the game's client area.
    fn click(&mut self, at: (f64, f64)) -> Result<(), Stop>;
    /// Turns the wheel at `at`; negative scrolls the list down.
    fn wheel(&mut self, at: (f64, f64), notches: i32) -> Result<(), Stop>;
    /// The next lock the game confirms within `wait`, as the guid and its
    /// lock now.
    fn next_lock(&mut self, wait: Duration) -> Result<Option<(u64, bool)>, Stop>;
    fn pause(&mut self, wait: Duration) -> Result<(), Stop>;
    /// What the game shows now.
    fn look(&mut self) -> Result<Screen, Stop>;
    /// Presses at `from`, moves to `to` and lets go.
    fn drag(&mut self, from: (f64, f64), to: (f64, f64)) -> Result<(), Stop>;
    /// Presses a key.
    fn press(&mut self, key: Key) -> Result<(), Stop>;
}

/// The game's keys the actions press.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    /// Opens the bag from the world.
    Bag,
    /// Esc: closes a menu, a panel or a dialog, a step back to the world.
    Back,
    /// Opens the character screen from the world.
    Characters,
    /// Opens the artifact list from the character screen's artifact page.
    Open,
    /// Puts on the piece picked in the artifact list.
    Replace,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Target {
    pub guid: u64,
    /// The lock it should end with; `None` only selects it, its lock left as
    /// the game has it, whatever Moongazer's data last read.
    pub lock: Option<bool>,
}

/// Why the actions stopped, and the artifact whose lock may be left changed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Failure {
    Stopped(Stop),
    /// The bag's artifacts could not be brought up.
    NotBag,
    /// A dialog covers the bag.
    Covered,
    /// "Show 5-star artifacts in order of acquisition" could not be turned on.
    NotInOrder,
    /// No reply came to a click on the lock: not the bag, or another screen.
    NoReply,
    /// A reply said something else than the click should have done.
    Unexpected,
    /// A cell held an artifact this account's data does not know.
    Unknown,
    /// The artifact was not found where it should be.
    NotFound(u64),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failed {
    pub failure: Failure,
    /// An artifact whose lock was clicked and not clicked back.
    pub changed: Option<u64>,
}

impl From<Stop> for Failed {
    fn from(stop: Stop) -> Self {
        Self {
            failure: Failure::Stopped(stop),
            changed: None,
        }
    }
}

/// Sets each target's lock. `order` is the account's 5-star artifacts from
/// the highest guid down, `total` every artifact the bag lists. `done` hears
/// each target that is done.
pub fn run(
    game: &mut impl Game,
    bag: &Bag,
    order: &[u64],
    total: usize,
    targets: &[Target],
    mut done: impl FnMut(u64),
) -> Result<(), Failed> {
    let place: HashMap<u64, i64> = order
        .iter()
        .zip(0..)
        .map(|(guid, index)| (*guid, index))
        .collect();
    let mut targets: Vec<(i64, Target)> = targets
        .iter()
        .map(|target| {
            place
                .get(&target.guid)
                .map(|index| (*index, *target))
                .ok_or(Failed {
                    failure: Failure::NotFound(target.guid),
                    changed: None,
                })
        })
        .collect::<Result<_, _>>()?;
    // Down the list, so the grid only scrolls one way.
    targets.sort_by_key(|(index, _)| *index);
    let rows = i64::try_from(total.div_ceil(bag.columns as usize)).unwrap_or(i64::MAX);
    let mut grid = Grid {
        bag,
        scroll: 0.0,
        max: bag.max_scroll(rows),
        shift: 0,
    };
    let screen = prepare(game, bag)?;
    sort_from_top(game, &grid, screen)?;
    for (index, target) in targets {
        set_one(game, &mut grid, &place, index, target)?;
        done(target.guid);
    }
    Ok(())
}

/// Brings up the bag's artifacts with "show 5-star artifacts in order of
/// acquisition" on, from wherever the game is: in the bag its artifact tab is
/// picked; under a dialog, or on a page like the bag whose tab does not
/// answer, Esc steps back; elsewhere the bag's key opens it from the world,
/// and where it does not, Esc steps back towards the world for the next
/// round.
fn prepare(game: &mut impl Game, bag: &Bag) -> Result<Screen, Failed> {
    let failed = |failure| Failed {
        failure,
        changed: None,
    };
    let mut screen = game.look()?;
    let mut tab_tried = false;
    for _ in 0..ROUNDS {
        if screen.artifacts {
            break;
        }
        if screen.bag && !tab_tried {
            game.click(bag.tab)?;
            game.pause(TAB_WAIT)?;
            tab_tried = true;
        } else if screen.bag || screen.covered {
            game.press(Key::Back)?;
            game.pause(BACK_WAIT)?;
            tab_tried = false;
        } else {
            game.press(Key::Bag)?;
            game.pause(OPEN_WAIT)?;
            screen = game.look()?;
            if screen.bag || screen.covered {
                tab_tried = false;
                continue;
            }
            game.press(Key::Back)?;
            game.pause(BACK_WAIT)?;
        }
        screen = game.look()?;
    }
    if !screen.artifacts {
        return Err(failed(if screen.covered {
            Failure::Covered
        } else {
            Failure::NotBag
        }));
    }
    Ok(screen)
}

/// Where the grid is: how far the list is scrolled, and how far the cells are
/// from where the guids put them.
struct Grid<'a> {
    bag: &'a Bag,
    /// Kept to the notch, not rounded to rows: a row is not a whole number of
    /// notches, and rounding would add up down a long list.
    scroll: f64,
    max: f64,
    shift: i64,
}

impl Grid<'_> {
    /// Scrolls `cell` into view and returns its middle on screen.
    fn show(&mut self, game: &mut impl Game, cell: i64) -> Result<(f64, f64), Stop> {
        let columns = i64::from(self.bag.columns);
        let (row, column) = (cell.div_euclid(columns), cell.rem_euclid(columns));
        let (view_top, view_bottom) = self.bag.view;
        let y = self.bag.at(row, column, self.scroll).1;
        if y < view_top || y > view_bottom {
            // Its row to the top of the view, which leaves the rows below it
            // in view for the next targets.
            let want = self.bag.at(row, 0, 0.0).1 - self.bag.first.1;
            let want = want.clamp(0.0, self.max);
            #[expect(
                clippy::cast_possible_truncation,
                reason = "a bag's length in notches is a few thousand"
            )]
            let mut notches = ((want - self.scroll) / self.bag.notch).round() as i32;
            // At either end the list stops by itself: a few notches more make
            // sure it is there.
            if want >= self.max {
                notches += 2;
            } else if want <= 0.0 {
                notches -= 2;
            }
            game.wheel(self.bag.first, -notches)?;
            game.pause(SCROLL_WAIT)?;
            self.scroll = (self.scroll + f64::from(notches) * self.bag.notch).clamp(0.0, self.max);
        }
        Ok(self.bag.at(row, column, self.scroll))
    }
}

/// Turns "show 5-star artifacts in order of acquisition" on, which sorts the
/// list again from its top: should it be on already with the list scrolled,
/// it is turned off and on. Should the list stay where it was, its thumb is
/// dragged up, or the wheel turned should that not take or the list have no
/// bar.
fn sort_from_top(game: &mut impl Game, grid: &Grid, mut screen: Screen) -> Result<(), Failed> {
    let bar = grid.bag.bar;
    let at_top = |thumb: Option<(f64, f64)>| thumb.is_some_and(|(top, _)| top <= bar.top + AT_TOP);
    if screen.in_order && at_top(screen.thumb) {
        return Ok(());
    }
    let clicks = if screen.in_order { 2 } else { 1 };
    for _ in 0..clicks {
        game.click(grid.bag.in_order)?;
        game.pause(TAB_WAIT)?;
    }
    screen = game.look()?;
    if !screen.in_order {
        return Err(Failed {
            failure: Failure::NotInOrder,
            changed: None,
        });
    }
    if at_top(screen.thumb) {
        return Ok(());
    }
    if let Some((top, bottom)) = screen.thumb {
        // Up past the bar's end: the thumb stops there.
        game.drag((bar.x, f64::midpoint(top, bottom)), (bar.x, bar.top / 2.0))?;
        game.pause(SCROLL_WAIT)?;
        if at_top(game.look()?.thumb) {
            return Ok(());
        }
    }
    #[expect(
        clippy::cast_possible_truncation,
        reason = "a bag's length in notches is a few thousand"
    )]
    let up = (grid.max / grid.bag.notch).ceil() as i32 + 2;
    game.wheel(grid.bag.first, up)?;
    Ok(game.pause(SCROLL_WAIT)?)
}

/// Clicks the lock and waits for the game to say what it locked.
fn toggle(game: &mut impl Game, bag: &Bag) -> Result<(u64, bool), Failed> {
    game.click(bag.lock)?;
    game.next_lock(REPLY_WAIT)?.ok_or(Failed {
        failure: Failure::NoReply,
        changed: None,
    })
}

fn set_one(
    game: &mut impl Game,
    grid: &mut Grid,
    place: &HashMap<u64, i64>,
    index: i64,
    target: Target,
) -> Result<(), Failed> {
    for _ in 0..TRIES {
        let cell = index + grid.shift;
        if cell < 0 {
            break;
        }
        let at = grid.show(game, cell)?;
        game.click(at)?;
        game.pause(SELECT_WAIT)?;
        let (guid, locked) = toggle(game, grid.bag)?;
        if guid == target.guid {
            if target.lock == Some(locked) {
                return Ok(());
            }
            // It was set already, or is only to be selected: the click that
            // told it goes back.
            return match toggle(game, grid.bag) {
                Ok((again, back)) if again == guid && back != locked => Ok(()),
                Ok(_) => Err(Failed {
                    failure: Failure::Unexpected,
                    changed: Some(guid),
                }),
                Err(failed) => Err(Failed {
                    changed: Some(guid),
                    ..failed
                }),
            };
        }
        // Another artifact: its lock goes back, and its place says where
        // the cells are.
        match toggle(game, grid.bag) {
            Ok((again, back)) if again == guid && back != locked => {}
            Ok(_) => {
                return Err(Failed {
                    failure: Failure::Unexpected,
                    changed: Some(guid),
                });
            }
            Err(failed) => {
                return Err(Failed {
                    changed: Some(guid),
                    ..failed
                });
            }
        }
        let Some(&found) = place.get(&guid) else {
            return Err(Failed {
                failure: Failure::Unknown,
                changed: None,
            });
        };
        grid.shift = cell - found;
    }
    Err(Failed {
        failure: Failure::NotFound(target.guid),
        changed: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A bag of `shown` guids, newest first, and the game's lock on each.
    struct FakeBag {
        bag: Bag,
        shown: Vec<u64>,
        locked: HashMap<u64, bool>,
        /// How far the list is scrolled down.
        scroll: f64,
        selected: Option<u64>,
        replies: Vec<(u64, bool)>,
        clicks: usize,
        screen: Screen,
        /// Whether a drag moves the thumb.
        drags: bool,
        /// Whether the switch takes the list to its top.
        resets: bool,
        /// Notches turned up.
        up: i32,
        /// Whether the key opens the bag.
        opens: bool,
        /// Menus over the world that Esc closes one at a time; the bag's key
        /// does nothing in them.
        menus: u32,
        /// The page shown looks like the bag, but its tab does nothing.
        lookalike: bool,
        keys: Vec<Key>,
    }

    /// The thumb's length.
    const THUMB: f64 = 0.03;

    impl FakeBag {
        fn new(shown: Vec<u64>) -> Self {
            Self {
                bag: Bag::TEST,
                locked: shown.iter().map(|guid| (*guid, false)).collect(),
                shown,
                scroll: 0.0,
                selected: None,
                replies: Vec::new(),
                clicks: 0,
                screen: Screen {
                    bag: true,
                    covered: false,
                    artifacts: true,
                    in_order: true,
                    thumb: None,
                },
                opens: true,
                menus: 0,
                lookalike: false,
                keys: Vec::new(),
                drags: true,
                resets: true,
                up: 0,
            }
        }

        /// How far the thumb moves from the list's top to its end.
        fn travel(&self) -> f64 {
            self.bag.bar.bottom - THUMB - self.bag.bar.top
        }

        fn thumb(&self) -> Option<(f64, f64)> {
            let max = self.bag.max_scroll(self.rows());
            (max > 0.0).then(|| {
                let top = self.bag.bar.top + self.travel() * self.scroll / max;
                (top, top + THUMB)
            })
        }

        fn rows(&self) -> i64 {
            i64::try_from(self.shown.len().div_ceil(self.bag.columns as usize)).unwrap()
        }

        /// The cell under a point in view, or none between cells.
        fn cell_at(&self, at: (f64, f64)) -> Option<i64> {
            let (top, bottom) = self.bag.view;
            if at.1 < top - 0.05 || at.1 > bottom + 0.05 {
                return None;
            }
            let row = (at.1 + self.scroll - self.bag.first.1) / self.bag.step.1;
            let column = (at.0 - self.bag.first.0) / self.bag.step.0;
            let on_cell = |place: f64| (place - place.round()).abs() < 0.35;
            if !on_cell(row) || !on_cell(column) || column.round() >= f64::from(self.bag.columns) {
                return None;
            }
            #[expect(clippy::cast_possible_truncation, reason = "a test bag")]
            let (row, column) = (row.round() as i64, column.round() as i64);
            Some(row * i64::from(self.bag.columns) + column)
        }
    }

    impl Game for FakeBag {
        fn click(&mut self, at: (f64, f64)) -> Result<(), Stop> {
            self.clicks += 1;
            if at == self.bag.tab {
                self.screen.artifacts |= self.screen.bag && !self.lookalike;
            } else if at == self.bag.in_order {
                if self.screen.artifacts {
                    self.screen.in_order = !self.screen.in_order;
                    if self.resets {
                        self.scroll = 0.0;
                    }
                }
            } else if at == self.bag.lock {
                if let Some(guid) = self.selected {
                    let lock = self.locked.entry(guid).or_default();
                    *lock = !*lock;
                    self.replies.push((guid, *lock));
                }
            } else if let Some(index) = self.cell_at(at) {
                self.selected = usize::try_from(index)
                    .ok()
                    .and_then(|index| self.shown.get(index).copied());
            }
            Ok(())
        }

        fn wheel(&mut self, _: (f64, f64), notches: i32) -> Result<(), Stop> {
            self.up += notches.max(0);
            let max = self.bag.max_scroll(self.rows());
            self.scroll = (self.scroll - f64::from(notches) * self.bag.notch).clamp(0.0, max);
            Ok(())
        }

        fn next_lock(&mut self, _: Duration) -> Result<Option<(u64, bool)>, Stop> {
            Ok((!self.replies.is_empty()).then(|| self.replies.remove(0)))
        }

        fn pause(&mut self, _: Duration) -> Result<(), Stop> {
            Ok(())
        }

        fn look(&mut self) -> Result<Screen, Stop> {
            Ok(Screen {
                thumb: self.thumb(),
                ..self.screen
            })
        }

        fn press(&mut self, key: Key) -> Result<(), Stop> {
            self.keys.push(key);
            match key {
                Key::Bag => {
                    self.screen.bag |= self.opens && self.menus == 0 && !self.screen.covered;
                }
                Key::Back if self.screen.covered => {
                    self.screen.covered = false;
                    self.screen.bag = true;
                }
                Key::Back if self.screen.bag => {
                    self.screen.bag = false;
                    self.lookalike = false;
                }
                // Esc in the world opens its menu.
                Key::Back if self.menus == 0 => self.menus = 1,
                Key::Back => self.menus -= 1,
                _ => {}
            }
            Ok(())
        }

        fn drag(&mut self, from: (f64, f64), to: (f64, f64)) -> Result<(), Stop> {
            let Some((top, bottom)) = self.thumb() else {
                return Ok(());
            };
            if self.drags && (top..=bottom).contains(&from.1) {
                let travel = self.travel();
                let moved = (top + to.1 - from.1 - self.bag.bar.top).clamp(0.0, travel);
                self.scroll = moved / travel * self.bag.max_scroll(self.rows());
            }
            Ok(())
        }
    }

    /// With the bag listing just what it shows.
    fn run_all(
        game: &mut FakeBag,
        order: &[u64],
        targets: &[Target],
        done: impl FnMut(u64),
    ) -> Result<(), Failed> {
        let total = game.shown.len();
        run(game, &Bag::TEST, order, total, targets, done)
    }

    fn guids(count: u64) -> Vec<u64> {
        (0..count).map(|n| (7 << 32) + 1000 - n).collect()
    }

    fn lock(guid: u64) -> Target {
        Target {
            guid,
            lock: Some(true),
        }
    }

    fn select(guid: u64) -> Target {
        Target { guid, lock: None }
    }

    #[test]
    fn each_target_is_locked_where_the_guids_put_it() {
        let order = guids(200);
        let mut game = FakeBag::new(order.clone());
        let targets = [lock(order[3]), lock(order[90]), lock(order[41])];
        let mut done = Vec::new();
        run_all(&mut game, &order, &targets, |guid| done.push(guid)).unwrap();
        assert_eq!(done, [order[3], order[41], order[90]]);
        let locked: Vec<u64> = order.iter().copied().filter(|g| game.locked[g]).collect();
        assert_eq!(locked, [order[3], order[41], order[90]]);
        // A cell and the lock each.
        assert_eq!(game.clicks, 6);
    }

    #[test]
    fn artifacts_gone_since_the_data_move_the_cells_back_and_are_clicked_back() {
        let order = guids(100);
        let shown: Vec<u64> = order
            .iter()
            .copied()
            .filter(|guid| *guid != order[2] && *guid != order[10])
            .collect();
        let mut game = FakeBag::new(shown);
        run_all(&mut game, &order, &[lock(order[30])], |_| {}).unwrap();
        assert!(game.locked[&order[30]]);
        assert_eq!(game.locked.values().filter(|locked| **locked).count(), 1);
        // The wrong cell's lock and back, then the right one's.
        assert_eq!(game.clicks, 3 + 2);
    }

    #[test]
    fn an_artifact_the_data_lacks_stops_with_its_lock_clicked_back() {
        let order = guids(100);
        let mut shown = vec![(7 << 32) + 2000];
        shown.extend(&order);
        let mut game = FakeBag::new(shown);
        let failed = run_all(&mut game, &order, &[lock(order[0])], |_| {}).unwrap_err();
        assert_eq!(failed.failure, Failure::Unknown);
        assert_eq!(game.locked.values().filter(|locked| **locked).count(), 0);
    }

    #[test]
    fn the_switch_takes_the_list_to_its_top_first() {
        let order = guids(300);
        let mut game = FakeBag::new(order.clone());
        game.scroll = 1.37;
        run_all(&mut game, &order, &[lock(order[2])], |_| {}).unwrap();
        assert!(game.locked[&order[2]] && game.screen.in_order);
        // Off and on, then a cell and the lock.
        assert_eq!((game.clicks, game.up), (4, 0));
    }

    #[test]
    fn the_thumb_takes_the_list_up_when_the_switch_does_not() {
        let order = guids(300);
        let mut game = FakeBag::new(order.clone());
        game.scroll = 1.37;
        game.resets = false;
        run_all(
            &mut game,
            &order,
            &[lock(order[2]), lock(order[150])],
            |_| {},
        )
        .unwrap();
        assert!(game.locked[&order[2]] && game.locked[&order[150]]);
        assert_eq!(game.clicks, 6);
        // Dragged there, not turned.
        assert_eq!(game.up, 0);
    }

    #[test]
    fn the_wheel_takes_the_list_up_when_the_drag_does_not() {
        let order = guids(300);
        let mut game = FakeBag::new(order.clone());
        game.scroll = 1.37;
        game.drags = false;
        game.resets = false;
        run_all(&mut game, &order, &[lock(order[2])], |_| {}).unwrap();
        assert!(game.locked[&order[2]]);
        assert_eq!(game.clicks, 4);
        assert!(game.up > 0);
    }

    #[test]
    fn the_bag_its_artifacts_and_the_order_are_brought_up_first() {
        let order = guids(20);
        let mut game = FakeBag::new(order.clone());
        game.screen = Screen {
            bag: false,
            covered: false,
            artifacts: false,
            in_order: false,
            thumb: None,
        };
        run_all(&mut game, &order, &[lock(order[5])], |_| {}).unwrap();
        assert!(game.locked[&order[5]]);
        // The tab, the switch, then a cell and the lock.
        assert_eq!(game.clicks, 4);
    }

    #[test]
    fn esc_steps_back_from_a_dialog_or_menus_the_game_has_open() {
        let order = guids(20);
        let mut covered = FakeBag::new(order.clone());
        covered.screen.bag = false;
        covered.screen.artifacts = false;
        covered.screen.covered = true;
        run_all(&mut covered, &order, &[lock(order[5])], |_| {}).unwrap();
        assert_eq!(covered.keys, [Key::Back]);
        let mut menus = FakeBag::new(order.clone());
        menus.screen.bag = false;
        menus.screen.artifacts = false;
        menus.menus = 2;
        run_all(&mut menus, &order, &[lock(order[5])], |_| {}).unwrap();
        assert!(menus.locked[&order[5]]);
        assert_eq!(
            menus.keys,
            [Key::Bag, Key::Back, Key::Bag, Key::Back, Key::Bag]
        );
    }

    #[test]
    fn esc_leaves_a_page_like_the_bag_whose_tab_does_not_answer() {
        let order = guids(20);
        let mut game = FakeBag::new(order.clone());
        game.screen.artifacts = false;
        game.lookalike = true;
        run_all(&mut game, &order, &[lock(order[5])], |_| {}).unwrap();
        assert!(game.locked[&order[5]]);
        assert_eq!(game.keys, [Key::Back, Key::Bag]);
    }

    #[test]
    fn nothing_is_clicked_when_the_bag_does_not_open() {
        let order = guids(20);
        let mut shut = FakeBag::new(order.clone());
        shut.screen.bag = false;
        shut.screen.artifacts = false;
        shut.opens = false;
        let failed = run_all(&mut shut, &order, &[lock(order[5])], |_| {}).unwrap_err();
        assert_eq!(failed.failure, Failure::NotBag);
        assert_eq!((shut.clicks, shut.up), (0, 0));
    }

    #[test]
    fn cells_far_down_a_long_list_are_hit_without_corrections() {
        // A row is not a whole number of notches: rounded per row, the
        // error would add up to a wrong cell long before the end.
        let order = guids(2400);
        let mut game = FakeBag::new(order.clone());
        let targets: Vec<Target> = [5, 700, 1601, 2390, 2399].map(|n| lock(order[n])).into();
        run_all(&mut game, &order, &targets, |_| {}).unwrap();
        assert!(targets.iter().all(|target| game.locked[&target.guid]));
        assert_eq!(game.clicks, 2 * targets.len());
    }

    #[test]
    fn the_last_row_is_reached_though_the_list_stops_scrolling() {
        let order = guids(203);
        let mut game = FakeBag::new(order.clone());
        let targets = [lock(order[202]), lock(order[196])];
        run_all(&mut game, &order, &targets, |_| {}).unwrap();
        assert!(game.locked[&order[202]] && game.locked[&order[196]]);
        // Straight there: a cell and the lock each.
        assert_eq!(game.clicks, 4);
    }

    #[test]
    fn a_target_set_already_is_clicked_back() {
        let order = guids(20);
        let mut game = FakeBag::new(order.clone());
        game.locked.insert(order[5], true);
        run_all(&mut game, &order, &[lock(order[5])], |_| {}).unwrap();
        assert!(game.locked[&order[5]]);
    }

    #[test]
    fn a_target_only_to_select_ends_selected_with_its_lock_as_it_was() {
        let order = guids(20);
        for was in [false, true] {
            let mut game = FakeBag::new(order.clone());
            game.locked.insert(order[5], was);
            run_all(&mut game, &order, &[select(order[5])], |_| {}).unwrap();
            assert_eq!(game.locked[&order[5]], was);
            assert_eq!(game.selected, Some(order[5]));
        }
    }

    #[test]
    fn no_reply_stops_with_nothing_changed() {
        let order = guids(20);
        let mut game = FakeBag::new(Vec::new());
        let failed = run_all(&mut game, &order, &[lock(order[5])], |_| {}).unwrap_err();
        assert_eq!(
            failed,
            Failed {
                failure: Failure::NoReply,
                changed: None
            }
        );
    }

    #[test]
    fn a_guid_the_data_lacks_cannot_be_a_target() {
        let order = guids(20);
        let mut game = FakeBag::new(order.clone());
        let failed = run_all(&mut game, &order, &[lock(1)], |_| {}).unwrap_err();
        assert_eq!(failed.failure, Failure::NotFound(1));
        assert_eq!(game.clicks, 0);
    }
}
