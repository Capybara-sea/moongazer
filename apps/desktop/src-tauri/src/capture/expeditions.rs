// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Two expedition replies upstream leaves unread (7.2), so the export kept the old expeditions
//! until the expedition screen was opened again:
//!
//! - Sending characters while others are out: the reply lists everyone out beside the requests
//!   (7.2 command 7904, `{8: entry, 10: request}`), and upstream reads it only when the two name
//!   the same characters. Without the others it is the reply upstream reads.
//! - Collecting rewards: the reply has one entry per character collected, each its expedition
//!   (`{expedition, hours, character}`, as a request names it) beside the rewards (7.2 command
//!   23263). Those characters are no longer out.

use std::collections::HashSet;

use teyvatme_core::decode;
use teyvatme_protocol::{
    CommandMatch, EXPEDITION_HOURS, Expedition, GameCommand, matches_expedition_start_rsp,
};

use super::anecdotes::{Value, encode, parse};

/// Upstream's reading of `commands`, one at a time, with what a reply it left unread says right
/// after it: the characters just sent, or the ones collected (as not out). In its place, as the
/// batch is applied in order: a collect and a send of the same character can come together.
pub fn classify(commands: &[GameCommand]) -> Vec<(u16, CommandMatch)> {
    let mut classified = Vec::new();
    for command in commands {
        let mut found = decode::classify_commands(std::slice::from_ref(command));
        let unread = found
            .iter()
            .all(|(_, found)| matches!(found, CommandMatch::Flat(_) | CommandMatch::Records(_)));
        if !command.sent && unread {
            let payload = &command.proto_data;
            if let Some(list) = sent_among_others(payload).or_else(|| collected(payload)) {
                found.push((command.command_id, CommandMatch::ExpeditionsSent(list)));
            }
        }
        classified.extend(found);
    }
    classified
}

/// The characters just sent, from a send reply that also lists characters out before.
fn sent_among_others(payload: &[u8]) -> Option<Vec<Expedition>> {
    let fields = parse(payload)?;
    let asked: HashSet<u64> = fields
        .iter()
        .filter_map(|field| match field.value {
            Value::Bytes(body) => request(body).map(|(guid, ..)| guid),
            _ => None,
        })
        .collect();
    let kept: Vec<_> = fields
        .iter()
        .filter(|field| match field.value {
            Value::Bytes(body) => {
                request(body).is_some()
                    || entry_guid(body).is_some_and(|guid| asked.contains(&guid))
            }
            _ => true,
        })
        .collect();
    if asked.is_empty() || kept.len() == fields.len() {
        return None;
    }
    matches_expedition_start_rsp(&encode(kept.into_iter())?)
}

/// The characters whose rewards were just collected, as not out.
fn collected(payload: &[u8]) -> Option<Vec<Expedition>> {
    let fields = parse(payload)?;
    let number = fields.first()?.number;
    fields
        .iter()
        .map(|field| {
            let Value::Bytes(entry) = field.value else {
                return None;
            };
            if field.number != number {
                return None;
            }
            let mut found = None;
            for part in parse(entry)? {
                let Value::Bytes(body) = part.value else {
                    return None;
                };
                if let Some(request) = request(body)
                    && found.replace(request).is_some()
                {
                    return None;
                }
            }
            let (avatar_guid, expedition_id, hours) = found?;
            Some(Expedition {
                avatar_guid,
                state: 0,
                expedition_id,
                hours,
                start_time: 0,
                shorten_ratio: 0.0,
            })
        })
        .collect()
}

/// `(character, expedition, hours)` of a message that is one expedition as a request names it:
/// three numbers (and, in a collect reply, the time a talent takes off).
fn request(body: &[u8]) -> Option<(u64, u32, u32)> {
    let (mut guid, mut id, mut hours) = (None, None, None);
    for field in parse(body)? {
        let n = match field.value {
            Value::Fixed => continue,
            Value::Bytes(_) => return None,
            Value::Varint(n) => n,
        };
        let slot = if n > u64::from(u32::MAX) {
            &mut guid
        } else if EXPEDITION_HOURS.iter().any(|&h| u64::from(h) == n) {
            &mut hours
        } else if (1..=99).contains(&(n / 100)) && (1..=9).contains(&(n % 100)) {
            // An expedition: a region times 100 plus a slot, as upstream tells one.
            &mut id
        } else {
            return None;
        };
        if slot.replace(n).is_some() {
            return None;
        }
    }
    Some((guid?, u32::try_from(id?).ok()?, u32::try_from(hours?).ok()?))
}

/// The character of a send reply's entry: its one number too large for anything else.
fn entry_guid(body: &[u8]) -> Option<u64> {
    let mut guids = parse(body)?
        .into_iter()
        .filter_map(|field| match field.value {
            Value::Varint(n) if n > u64::from(u32::MAX) => Some(n),
            _ => None,
        });
    let guid = guids.next()?;
    guids.next().is_none().then_some(guid)
}

#[cfg(test)]
mod tests {
    use teyvatme_core::player_data::PlayerData;
    use teyvatme_game_data::AnimeGameData;

    use super::*;

    const SENT: u64 = 1_790_000_000;
    const AGAIN: u64 = SENT + 3_600;
    const NOW: u64 = 1_800_000_000;

    fn varint(mut value: u64, out: &mut Vec<u8>) {
        while value >= 0x80 {
            out.push((value & 0x7f) as u8 | 0x80);
            value >>= 7;
        }
        out.push(value as u8);
    }

    fn number(field: u64, value: u64, out: &mut Vec<u8>) {
        varint(field << 3, out);
        varint(value, out);
    }

    fn bytes(field: u64, body: &[u8], out: &mut Vec<u8>) {
        varint(field << 3 | 2, out);
        varint(body.len() as u64, out);
        out.extend_from_slice(body);
    }

    /// Character `n`, an obviously fake guid.
    fn guid(n: u64) -> u64 {
        1 << 32 | n
    }

    /// Character `n` on expedition `100 + n` for 20 hours, as 7.2 asks for it:
    /// `{5: expedition, 12: hours, 13: character}`.
    fn request(n: u64) -> Vec<u8> {
        let mut out = Vec::new();
        number(5, 100 + n, &mut out);
        number(12, 20, &mut out);
        number(13, guid(n), &mut out);
        out
    }

    /// Character `n` out since `at`, as 7.2 lists it: `{1: character, 2: {1: state, 2:
    /// expedition, 3: hours, 4: sent at}}`.
    fn entry(n: u64, at: u64) -> Vec<u8> {
        let mut info = Vec::new();
        for (field, value) in [(1, 1), (2, 100 + n), (3, 20), (4, at)] {
            number(field, value, &mut info);
        }
        let mut out = Vec::new();
        number(1, guid(n), &mut out);
        bytes(2, &info, &mut out);
        out
    }

    /// The send reply: everyone out (`8`), each since `at`, and the characters asked for (`10`).
    fn send_reply(out: &[(u64, u64)], asked: &[u64]) -> Vec<u8> {
        let mut reply = Vec::new();
        for &(n, at) in out {
            bytes(8, &entry(n, at), &mut reply);
        }
        for &n in asked {
            bytes(10, &request(n), &mut reply);
        }
        reply
    }

    /// The collect reply: per character its expedition, with the time a talent takes off (`1`,
    /// an f32), and a reward (`{1: item, 2: count}`).
    fn collect_reply(collected: &[u64]) -> Vec<u8> {
        let mut reply = Vec::new();
        for &n in collected {
            let mut expedition = vec![1 << 3 | 5];
            expedition.extend(0.25f32.to_le_bytes());
            expedition.extend(request(n));
            let (mut item, mut reward) = (Vec::new(), Vec::new());
            number(1, 101_001, &mut reward);
            number(2, 8, &mut reward);
            bytes(2, &expedition, &mut item);
            bytes(14, &reward, &mut item);
            bytes(14, &item, &mut reply);
        }
        reply
    }

    fn command(payload: Vec<u8>) -> GameCommand {
        GameCommand {
            command_id: 2,
            header_len: 0,
            data_len: payload.len() as u32,
            proto_header: Vec::new(),
            proto_data: payload,
            sent: false,
        }
    }

    /// How many readings `classify` adds to upstream's for `payload`.
    fn added(payload: Vec<u8>) -> usize {
        let command = command(payload);
        let read = |classified: Vec<(u16, CommandMatch)>| {
            classified
                .iter()
                .filter(|(_, found)| matches!(found, CommandMatch::ExpeditionsSent(_)))
                .count()
        };
        read(classify(std::slice::from_ref(&command))) - read(decode::classify_commands(&[command]))
    }

    /// Characters 1-5 out since `SENT`, then each batch as the decoder applies it. Returns the
    /// export's expeditions as (expedition, sent at).
    fn after(batches: Vec<Vec<Vec<u8>>>) -> Vec<(u32, u32)> {
        let mut data = PlayerData::new(AnimeGameData::new());
        let out: Vec<_> = (1..=5).map(|n| (n, SENT)).collect();
        let held = matches_expedition_start_rsp(&send_reply(&out, &[1, 2, 3, 4, 5])).unwrap();
        decode::apply_commands(&mut data, vec![(1, CommandMatch::ExpeditionsSent(held))]);
        for batch in batches {
            let commands: Vec<_> = batch.into_iter().map(command).collect();
            decode::apply_commands(&mut data, classify(&commands));
        }
        let mut found: Vec<(u32, u32)> = data
            .gi_tasks(NOW)
            .and_then(|tasks| tasks.expeditions)
            .unwrap_or_default()
            .iter()
            .map(|e| (e.id, e.start))
            .collect();
        found.sort_unstable();
        found
    }

    #[test]
    fn one_sent_while_others_are_out_is_out_again() {
        let out = [(1, SENT), (2, SENT), (3, AGAIN), (4, SENT), (5, SENT)];
        let reply = send_reply(&out, &[3]);
        assert!(matches_expedition_start_rsp(&reply).is_none());
        let (s, a) = (SENT as u32, AGAIN as u32);
        assert_eq!(
            after(vec![vec![reply]]),
            [(101, s), (102, s), (103, a), (104, s), (105, s)]
        );
    }

    #[test]
    fn the_ones_collected_are_no_longer_out() {
        let s = SENT as u32;
        assert_eq!(
            after(vec![vec![collect_reply(&[1, 2])]]),
            [(103, s), (104, s), (105, s)]
        );
    }

    #[test]
    fn all_collected_and_sent_again_in_one_batch_are_out() {
        let out: Vec<_> = (1..=5).map(|n| (n, AGAIN)).collect();
        let batch = vec![
            collect_reply(&[1, 2, 3, 4, 5]),
            send_reply(&out, &[1, 2, 3, 4, 5]),
        ];
        let a = AGAIN as u32;
        assert_eq!(
            after(vec![batch]),
            [(101, a), (102, a), (103, a), (104, a), (105, a)]
        );
    }

    #[test]
    fn two_sent_one_by_one_in_one_batch_are_both_out_again() {
        let first = [(1, AGAIN), (2, SENT), (3, SENT), (4, SENT), (5, SENT)];
        let second = [(1, AGAIN), (2, AGAIN), (3, SENT), (4, SENT), (5, SENT)];
        let batch = vec![send_reply(&first, &[1]), send_reply(&second, &[2])];
        let (s, a) = (SENT as u32, AGAIN as u32);
        assert_eq!(
            after(vec![batch]),
            [(101, a), (102, a), (103, s), (104, s), (105, s)]
        );
    }

    #[test]
    fn a_reply_upstream_reads_gains_nothing() {
        let out: Vec<_> = (1..=5).map(|n| (n, SENT)).collect();
        assert_eq!(added(send_reply(&out, &[1, 2, 3, 4, 5])), 0);
    }

    #[test]
    fn a_reply_without_the_one_asked_for_or_a_weapon_like_list_reads_as_nothing() {
        let others: Vec<_> = (2..=5).map(|n| (n, SENT)).collect();
        assert_eq!(added(send_reply(&others, &[1])), 0);
        // A level 20 weapon (id 11509) beside a guid is no expedition.
        let (mut weapon, mut item, mut list) = (Vec::new(), Vec::new(), Vec::new());
        number(5, 11_509, &mut weapon);
        number(12, 20, &mut weapon);
        number(13, guid(1), &mut weapon);
        bytes(2, &weapon, &mut item);
        bytes(14, &item, &mut list);
        assert_eq!(added(list), 0);
        assert_eq!(added(collect_reply(&[1])), 1);
    }
}
