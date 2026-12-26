// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! What changed the account while playing: every message applied after the
//! login settled, kept with the batch it led to, so that a change can be
//! looked into later (which message, what it was read as, its bytes). The
//! login's own burst is its snapshot and is not kept.
//!
//! These are account data: they go to the database only, never to the log.

use std::collections::HashSet;

use base64::Engine as _;
use base64::prelude::BASE64_STANDARD;
use serde::Serialize;
use teyvatme_protocol::{CommandMatch, GameCommand, matches_get_authkey_rsp, union_commands};

/// What a cause from the anecdote book's notifies is read as (see anecdotes.rs).
pub const BOOK: &str = "moongazer anecdotes";
/// What a cause from a recipe, new track or blueprint message, or from a formula's item used up,
/// is read as (see collections.rs and formulas.rs).
pub const COLLECTIONS: &str = "moongazer collections";

/// One message applied.
#[derive(Serialize)]
pub struct Cause {
    /// When its frame arrived (unix ms).
    t: u64,
    /// The command id.
    c: u16,
    /// What it was read as: upstream's name for the match, after Moongazer's
    /// own changes to it.
    k: &'static str,
    /// The packet's messages of this command id, base64: with the packet's
    /// first cause of that id only.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    b: Vec<String>,
}

#[derive(Default)]
pub struct Causes {
    on: bool,
    list: Vec<Cause>,
}

impl Causes {
    /// Keeps causes from now on (a login settled), or stops (a new login).
    /// Either way the ones held go.
    pub fn keep(&mut self, on: bool) {
        self.on = on;
        self.list.clear();
    }

    /// The causes since they were last taken.
    pub fn take(&mut self) -> Vec<Cause> {
        std::mem::take(&mut self.list)
    }

    /// Notes the matches of a packet that were applied, by command id and
    /// kind. `withheld`: the ids whose bytes are not kept.
    pub fn note(
        &mut self,
        at_ms: u64,
        commands: &[GameCommand],
        applied: &[(u16, &'static str)],
        withheld: &HashSet<u16>,
    ) {
        if !self.on {
            return;
        }
        let mut unions = None;
        let mut given = HashSet::new();
        for &(id, kind) in applied {
            let b = if !withheld.contains(&id) && given.insert(id) {
                messages(id, commands, &mut unions)
            } else {
                Vec::new()
            };
            self.list.push(Cause {
                t: at_ms,
                c: id,
                k: kind,
                b,
            });
        }
    }

    /// Notes a message Moongazer read itself, as `kind`.
    pub fn note_own(&mut self, at_ms: u64, command: &GameCommand, kind: &'static str) {
        if self.on {
            self.list.push(Cause {
                t: at_ms,
                c: command.command_id,
                k: kind,
                b: encoded([command.proto_data.as_slice()]),
            });
        }
    }
}

/// The ids of a packet's matches whose bytes are not kept: the wish
/// history's, and those that can hold other players' data (their profile
/// cards, a co-op party, co-op Stygian Onslaught records).
pub fn withheld(classified: &[(u16, CommandMatch)]) -> HashSet<u16> {
    classified
        .iter()
        .filter(|(_, found)| {
            !found.is_account_data()
                || matches!(
                    found,
                    CommandMatch::Profile(_)
                        | CommandMatch::Party(_)
                        | CommandMatch::StygianRecords(_)
                )
        })
        .map(|(id, _)| *id)
        .collect()
}

/// The packet's messages from the server with command id `id`: its own, and
/// those its bundles (`UnionCmdNotify`) carry, parsed once a packet.
fn messages(
    id: u16,
    commands: &[GameCommand],
    unions: &mut Option<Vec<GameCommand>>,
) -> Vec<String> {
    let received = || commands.iter().filter(|c| !c.sent);
    let inner =
        unions.get_or_insert_with(|| received().filter_map(union_commands).flatten().collect());
    encoded(
        received()
            .chain(inner.iter())
            .filter(|c| c.command_id == id)
            .map(|c| c.proto_data.as_slice()),
    )
}

/// `messages` in base64, but never one that reads as the wish history's key.
fn encoded<'a>(messages: impl IntoIterator<Item = &'a [u8]>) -> Vec<String> {
    messages
        .into_iter()
        .filter(|bytes| matches_get_authkey_rsp(bytes).is_none())
        .map(|bytes| BASE64_STANDARD.encode(bytes))
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use teyvatme_protocol::SocialProfile;

    use super::*;

    fn command(id: u16, data: &[u8], sent: bool) -> GameCommand {
        GameCommand {
            command_id: id,
            header_len: 0,
            data_len: u32::try_from(data.len()).unwrap(),
            proto_header: Vec::new(),
            proto_data: data.to_vec(),
            sent,
        }
    }

    /// A bundle of one command: entries in field 1, each the id in field 1
    /// and the message in field 2.
    fn bundle(id: u8, message: &[u8]) -> Vec<u8> {
        let mut entry = vec![0x08, id, 0x12, u8::try_from(message.len()).unwrap()];
        entry.extend(message);
        let mut bytes = vec![0x0a, u8::try_from(entry.len()).unwrap()];
        bytes.extend(entry);
        bytes
    }

    #[test]
    fn the_applied_messages_are_kept_once_settled_with_their_bytes_once() {
        let commands = [
            command(10, &[1, 2], false),
            command(10, &[3], false),
            command(20, &[4], true),
            command(30, &bundle(40, &[5, 6]), false),
            command(40, &[8], false),
            command(50, &[7], false),
        ];
        let applied = [
            (10, "items"),
            (10, "changed items"),
            (20, "scene request"),
            (40, "property update"),
            (50, "profile"),
        ];
        let withheld = HashSet::from([50]);
        let mut causes = Causes::default();
        causes.note(1, &commands, &applied, &withheld);
        assert!(causes.take().is_empty());
        causes.keep(true);
        causes.note(2, &commands, &applied, &withheld);
        let kept = serde_json::to_value(causes.take()).unwrap();
        assert_eq!(
            kept,
            json!([
                {"t": 2, "c": 10, "k": "items", "b": ["AQI=", "Aw=="]},
                {"t": 2, "c": 10, "k": "changed items"},
                {"t": 2, "c": 20, "k": "scene request"},
                {"t": 2, "c": 40, "k": "property update", "b": ["CA==", "BQY="]},
                {"t": 2, "c": 50, "k": "profile"},
            ])
        );
    }

    #[test]
    fn what_can_hold_other_players_data_keeps_no_bytes() {
        let classified = [
            (1, CommandMatch::Profile(SocialProfile::default())),
            (2, CommandMatch::Items(Vec::new())),
            (3, CommandMatch::StygianRecords(Vec::new())),
            (4, CommandMatch::Party(Vec::new())),
        ];
        assert_eq!(withheld(&classified), HashSet::from([1, 3, 4]));
    }
}
