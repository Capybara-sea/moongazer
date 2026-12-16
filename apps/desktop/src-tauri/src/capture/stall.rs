// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Tells when the server's side of a login has stopped decoding. The capture
//! can miss a packet the game got (pktmon's missed writes); the game never
//! asks for it again, so upstream's reassembler waits for it for good while
//! the client's own messages still decode and the login looks read.

use serde::Deserialize;
use serde::de::IgnoredAny;
use teyvatme_protocol::SnifferHandover;

/// New data for this long with no message out of it is a stall. In seven
/// recordings (some 12 hours in all) the longest wait that ended by itself,
/// behind a packet sent again or a long message, was 1.0 s.
pub const STALLED_MS: u64 = 5_000;
/// A stall the decoder may not skip (the login's data is not in) is past
/// hope after this long: not before a login lost to missed writes has moved
/// pktmon to the network interfaces (`NARROW_AFTER` in service.rs).
const HOPELESS_MS: u64 = 35_000;
/// How often a login that went past a gap is checked for its compressed
/// messages still decoding.
const CHECK_EVERY_MS: u64 = 30_000;

/// The server's side of one connection.
#[derive(Default)]
pub struct Stall {
    conv: u32,
    highest: Option<u32>,
    /// When new data first came with no message out of it since the last
    /// message, or since the skip.
    since_ms: Option<u64>,
    /// The gap this stall waits behind was skipped.
    skipped: bool,
    hopeless: bool,
    /// When to check the compressed messages next, once a gap was skipped.
    check_ms: Option<u64>,
    broken: bool,
}

impl Stall {
    /// A datagram of `conv` came with `sn` its newest push; `delivered` when
    /// messages came out with it. Returns how long nothing has, once that is
    /// a stall whose gap was not skipped yet.
    pub fn note(&mut self, conv: u32, sn: u32, delivered: bool, at_ms: u64) -> Option<u64> {
        if conv != self.conv {
            *self = Self {
                conv,
                ..Self::default()
            };
        }
        let new = self.highest.is_none_or(|highest| sn > highest);
        if new {
            self.highest = Some(sn);
        }
        if delivered {
            self.since_ms = None;
            self.skipped = false;
            self.hopeless = false;
            return None;
        }
        // Copies and packets sent again are no news.
        if !new {
            return None;
        }
        let waited = at_ms.saturating_sub(*self.since_ms.get_or_insert(at_ms));
        if waited
            >= if self.skipped {
                STALLED_MS
            } else {
                HOPELESS_MS
            }
        {
            self.hopeless = true;
        }
        (waited >= STALLED_MS && !self.skipped).then_some(waited)
    }

    pub fn skipped(&mut self, at_ms: u64) {
        self.skipped = true;
        self.hopeless = false;
        self.since_ms = Some(at_ms);
        self.check_ms = Some(at_ms + CHECK_EVERY_MS);
    }

    /// Whether the compressed messages are due a check.
    pub fn check_due(&mut self, at_ms: u64) -> bool {
        let due = !self.broken && self.check_ms.is_some_and(|due| at_ms >= due);
        if due {
            self.check_ms = Some(at_ms + CHECK_EVERY_MS);
        }
        due
    }

    pub fn set_broken(&mut self) {
        self.broken = true;
    }

    /// The rest of this login cannot be read, or not all of it: only logging
    /// in again gets past that.
    pub fn unreadable(&self) -> bool {
        self.hopeless || self.broken
    }
}

/// What upstream's hand-over says of the server's side, which it keeps
/// private but for its JSON.
#[derive(Deserialize)]
pub struct Held {
    rcv_nxt: Option<u32>,
    pushes: Vec<(u32, u8, IgnoredAny)>,
    /// A compressed message did not decode, so none after it will.
    #[serde(rename = "decompressor_broken")]
    pub broken: bool,
}

impl Held {
    pub fn of(handover: &SnifferHandover) -> Option<Self> {
        #[derive(Deserialize)]
        struct Lanes {
            /// Sent, then received.
            lanes: [Option<Held>; 2],
        }
        let json = serde_json::to_vec(handover).ok()?;
        let Lanes {
            lanes: [_, received],
        } = serde_json::from_slice(&json).ok()?;
        received
    }

    /// How many segments the first gap misses.
    pub fn missing(&self) -> u32 {
        (self.rcv_nxt.unwrap_or_default()..)
            .zip(&self.pushes)
            .find_map(|(next, (sn, ..))| sn.checked_sub(next).filter(|&missing| missing > 0))
            .unwrap_or_default()
    }
}

/// The conversation and the newest push of a datagram from the server, the
/// UDP payload `datagram`: segments of a 32-byte header (conversation at 0,
/// command at 8, sequence number at 16, length at 24) and their data.
pub fn newest_push(datagram: &[u8]) -> Option<(u32, u32)> {
    const HEADER: usize = 32;
    const PUSH: u8 = 81;
    let conv = u32::from_le_bytes(*datagram.first_chunk()?);
    let mut newest = None;
    let mut rest = datagram;
    while rest.len() >= HEADER {
        let word = |at: usize| Some(u32::from_le_bytes(*rest.get(at..)?.first_chunk()?));
        if rest[8] == PUSH {
            newest = newest.max(word(16));
        }
        let len = usize::try_from(word(24)?).ok()?;
        let Some(next) = rest.get(HEADER..).and_then(|data| data.get(len..)) else {
            break;
        };
        rest = next;
    }
    Some((conv, newest?))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Notes one new push every `every_ms` from `from_ms` for `for_ms`, none
    /// delivering, and returns the first wait reported.
    fn starve(stall: &mut Stall, sn: &mut u32, from_ms: u64, for_ms: u64) -> Option<u64> {
        (0..=for_ms / 100).find_map(|step| {
            *sn += 1;
            stall.note(1, *sn, false, from_ms + step * 100)
        })
    }

    #[test]
    fn new_data_without_a_message_for_long_is_a_stall() {
        let (mut stall, mut sn) = (Stall::default(), 0);
        assert_eq!(starve(&mut stall, &mut sn, 0, STALLED_MS - 100), None);
        assert_eq!(
            stall.note(1, sn + 1, false, STALLED_MS),
            Some(STALLED_MS),
            "the wait counts from the first datagram that brought nothing"
        );
        assert!(!stall.unreadable());
    }

    #[test]
    fn a_message_ends_the_wait() {
        let (mut stall, mut sn) = (Stall::default(), 0);
        for round in 0..10 {
            let at = round * STALLED_MS;
            assert_eq!(starve(&mut stall, &mut sn, at, STALLED_MS - 200), None);
            sn += 1;
            assert_eq!(stall.note(1, sn, true, at + STALLED_MS - 100), None);
        }
    }

    #[test]
    fn copies_and_silence_are_no_stall() {
        let mut stall = Stall::default();
        stall.note(1, 7, true, 0);
        // The same data again and again: nothing new to deliver.
        for at in 0..100 {
            assert_eq!(stall.note(1, 7, false, at * 1_000), None);
            assert_eq!(stall.note(1, 3, false, at * 1_000), None);
        }
        // A minute of nothing, then data: the wait starts with the data.
        assert_eq!(stall.note(1, 8, false, 160_000), None);
        assert!(!stall.unreadable());
    }

    #[test]
    fn a_new_conversation_starts_over() {
        let (mut stall, mut sn) = (Stall::default(), 100);
        starve(&mut stall, &mut sn, 0, STALLED_MS - 100);
        stall.skipped(STALLED_MS);
        stall.set_broken();
        assert_eq!(stall.note(2, 0, false, STALLED_MS + 100), None);
        assert!(!stall.unreadable());
        assert!(!stall.check_due(u64::MAX));
    }

    #[test]
    fn a_stall_that_outlives_its_skip_is_unreadable_until_a_message_comes() {
        let (mut stall, mut sn) = (Stall::default(), 0);
        assert!(starve(&mut stall, &mut sn, 0, STALLED_MS).is_some());
        stall.skipped(STALLED_MS);
        // Skipped once, not over and over.
        assert_eq!(starve(&mut stall, &mut sn, STALLED_MS, 20_000), None);
        assert!(stall.unreadable());
        stall.note(1, sn + 1, true, 30_000);
        assert!(!stall.unreadable());
        // The next gap may be skipped again.
        sn += 1;
        assert!(starve(&mut stall, &mut sn, 40_000, STALLED_MS).is_some());
    }

    #[test]
    fn a_stall_that_may_not_be_skipped_is_unreadable_only_much_later() {
        let mut stall = Stall::default();
        for sn in 0..HOPELESS_MS / 1_000 {
            stall.note(1, sn as u32, false, sn * 1_000);
            assert!(!stall.unreadable());
        }
        stall.note(1, 1_000, false, HOPELESS_MS);
        assert!(stall.unreadable());
    }

    #[test]
    fn the_first_gap_is_measured_from_the_position() {
        let missing = |rcv_nxt: u32, held: &[u32]| {
            Held {
                rcv_nxt: Some(rcv_nxt),
                pushes: held.iter().map(|&sn| (sn, 0, IgnoredAny)).collect(),
                broken: false,
            }
            .missing()
        };
        assert_eq!(missing(5, &[6, 7, 9]), 1);
        // Fragments already in order come first.
        assert_eq!(missing(5, &[5, 6, 10]), 3);
        assert_eq!(missing(5, &[5, 6]), 0);
        assert_eq!(missing(5, &[]), 0);
    }

    #[test]
    fn the_newest_push_is_read_past_other_segments() {
        let segment = |cmd: u8, sn: u32, len: usize| {
            let mut bytes = vec![0; 32 + len];
            bytes[..4].copy_from_slice(&9u32.to_le_bytes());
            bytes[8] = cmd;
            bytes[16..20].copy_from_slice(&sn.to_le_bytes());
            bytes[24..28].copy_from_slice(&(len as u32).to_le_bytes());
            bytes
        };
        let datagram = [segment(82, 99, 0), segment(81, 5, 7), segment(81, 4, 0)].concat();
        assert_eq!(newest_push(&datagram), Some((9, 5)));
        // Acknowledgements alone, a cut datagram and a runt.
        assert_eq!(newest_push(&segment(82, 99, 0)), None);
        assert_eq!(newest_push(&segment(81, 5, 7)[..35]), Some((9, 5)));
        assert_eq!(newest_push(&[1, 2, 3]), None);
    }
}
