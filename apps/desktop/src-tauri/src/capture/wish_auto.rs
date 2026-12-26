// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! When the wish history is read without being asked for, so that the wishes
//! seen as they were made get their official records: once a key of their
//! account arrives, and a while after a wish while the key lasts. `Reader`
//! drops one that comes due with no such wish left, or no key.

use std::collections::HashMap;
use std::time::{Duration, Instant};

/// After a wish: the history takes new wishes in about once an hour.
const AFTER_WISH: Duration = Duration::from_secs(70 * 60);
/// Until the next try, as long as some wish has no record yet.
const AGAIN: Duration = Duration::from_secs(60 * 60);
const TRIES: u8 = 3;

struct Due {
    at: Instant,
    tries: u8,
}

/// The next such read of each account, by UID.
#[derive(Default)]
pub struct AutoReads(HashMap<u64, Due>);

impl AutoReads {
    /// A key of the account arrived, or is still held as the app starts.
    pub fn on_key(&mut self, uid: u64, now: Instant) {
        self.0.insert(
            uid,
            Due {
                at: now,
                tries: TRIES,
            },
        );
    }

    /// The account made a wish: a run of them is read after the last.
    pub fn on_wish(&mut self, uid: u64, now: Instant) {
        self.0.insert(
            uid,
            Due {
                at: now + AFTER_WISH,
                tries: TRIES,
            },
        );
    }

    /// An account whose read is due; its next try is set with it.
    pub fn take_due(&mut self, now: Instant) -> Option<u64> {
        let (&uid, due) = self.0.iter_mut().find(|(_, due)| due.at <= now)?;
        due.tries -= 1;
        due.at = now + AGAIN;
        if due.tries == 0 {
            self.0.remove(&uid);
        }
        Some(uid)
    }

    pub fn remove(&mut self, uid: u64) {
        self.0.remove(&uid);
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MINUTE: Duration = Duration::from_secs(60);

    #[test]
    fn a_key_is_read_with_at_once_and_twice_more_an_hour_apart() {
        let now = Instant::now();
        let mut auto = AutoReads::default();
        auto.on_key(1, now);
        for hour in 0..3 {
            let at = now + 60 * hour * MINUTE;
            assert_eq!(auto.take_due(at), Some(1), "hour {hour}");
            assert_eq!(auto.take_due(at + 59 * MINUTE), None, "hour {hour}");
        }
        assert_eq!(auto.take_due(now + 600 * MINUTE), None);
    }

    #[test]
    fn a_run_of_wishes_is_read_after_the_last() {
        let now = Instant::now();
        let mut auto = AutoReads::default();
        auto.on_wish(1, now);
        auto.on_wish(1, now + 30 * MINUTE);
        assert_eq!(auto.take_due(now + 99 * MINUTE), None);
        assert_eq!(auto.take_due(now + 100 * MINUTE), Some(1));
        auto.remove(1);
        assert_eq!(auto.take_due(now + 600 * MINUTE), None);
    }
}
