// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The game's locks for the tests: clicks it takes or not, and replies read
//! at once, late or never.

use std::collections::{HashMap, HashSet};
use std::time::Duration;

use super::lock::{Reply, Stop};

/// What goes wrong with the clicks on locks and stars, each counted from 0.
#[derive(Default)]
pub struct Faults {
    /// The game does not take these.
    pub missed: Vec<usize>,
    /// The replies to these are never read.
    pub unread: Vec<usize>,
    /// The replies to these are read this late.
    pub late: Vec<(usize, Duration)>,
    /// The user stops it right after this one.
    pub stop_after: Option<usize>,
}

/// From pointing at a lock to the game taking the click.
const CLICK: Duration = Duration::from_millis(80);

#[derive(Default)]
pub struct Locks {
    pub locked: HashMap<u64, bool>,
    pub starred: HashSet<u64>,
    /// Each lock and star as last read.
    read: HashMap<u64, (bool, bool)>,
    /// Each with the time it is read.
    replies: Vec<(Duration, Reply)>,
    pub now: Duration,
    /// From a click to its reply being read.
    pub delay: Duration,
    pub faults: Faults,
    pub clicks: usize,
}

impl Locks {
    pub fn unlocked(guids: &[u64]) -> Self {
        Self {
            locked: guids.iter().map(|guid| (*guid, false)).collect(),
            ..Self::default()
        }
    }

    /// Gives the piece a star, and so a lock, as the game has it from before.
    pub fn star(&mut self, guid: u64) {
        self.locked.insert(guid, true);
        self.starred.insert(guid);
    }

    /// The lock's button: unlocking takes the star too.
    pub fn click(&mut self, guid: u64) {
        self.answer(guid, |locked, starred| (!locked, starred && !locked));
    }

    /// The star's button: a star locks the piece, and leaves it locked.
    pub fn click_star(&mut self, guid: u64) {
        self.answer(guid, |locked, starred| (locked || !starred, !starred));
    }

    /// Takes a click that turns the piece's lock and star into `change`'s.
    fn answer(&mut self, guid: u64, change: impl FnOnce(bool, bool) -> (bool, bool)) {
        let click = self.clicks;
        self.clicks += 1;
        self.now += CLICK;
        if self.faults.missed.contains(&click) {
            return;
        }
        let was = (
            self.locked.get(&guid).copied().unwrap_or_default(),
            self.starred.contains(&guid),
        );
        self.read.entry(guid).or_insert(was);
        let (locked, starred) = change(was.0, was.1);
        self.locked.insert(guid, locked);
        if starred {
            self.starred.insert(guid);
        } else {
            self.starred.remove(&guid);
        }
        if self.faults.unread.contains(&click) {
            return;
        }
        let late = self.faults.late.iter().find(|(late, _)| *late == click);
        let delay = late.map_or(self.delay, |(_, delay)| *delay);
        self.send(guid, locked, self.now + delay);
    }

    /// Has a lock read at `at`, or after those before it.
    pub fn send(&mut self, guid: u64, locked: bool, at: Duration) {
        let at = self.replies.last().map_or(at, |(last, _)| at.max(*last));
        let starred = self.starred.contains(&guid);
        let last = self.read.insert(guid, (locked, starred));
        let reply = Reply {
            guid,
            locked,
            repeat: last.is_some_and(|(last, _)| last == locked),
            starred,
            star_lost: !starred && last.is_some_and(|(_, last)| last),
        };
        self.replies.push((at, reply));
    }

    pub fn next(&mut self, wait: Duration) -> Result<Option<Reply>, Stop> {
        self.check()?;
        Ok(take(&mut self.replies, &mut self.now, wait))
    }

    /// Whether the user stopped it.
    pub fn check(&self) -> Result<(), Stop> {
        match self.faults.stop_after {
            Some(last) if self.clicks > last => Err(Stop::User),
            _ => Ok(()),
        }
    }

    /// No reply is left for the next action to take for its own.
    pub fn all_read(&self) -> bool {
        self.replies.is_empty()
    }
}

/// The first of `queue` if it is read within `wait`, which moves `now` on.
pub fn take<T>(queue: &mut Vec<(Duration, T)>, now: &mut Duration, wait: Duration) -> Option<T> {
    let until = *now + wait;
    if queue.first().is_none_or(|(at, _)| *at > until) {
        *now = until;
        return None;
    }
    let (at, reply) = queue.remove(0);
    *now = (*now).max(at);
    Some(reply)
}
