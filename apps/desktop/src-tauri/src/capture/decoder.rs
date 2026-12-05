// SPDX-License-Identifier: MIT
// Copyright (c) 2026 tawan475
// Portions copyright (c) 2025 Erik Gilling and irminsul contributors
// See THIRD_PARTY_NOTICES.md.
// Changes copyright (c) 2026 Capybara_sea
// Modified from apps/desktop/src/replay.rs and apps/desktop/src/monitor.rs of
// https://github.com/tawan475/teyvat.me-capture at v1.17.28.

//! The decoder: Ethernet frames in, the account as a Leyline export out.

use std::collections::{BTreeMap, HashMap};

use anyhow::Result;
use teyvatme_core::decode::{
    self, DataReplacement, DataVerdict, KeyReport, SnifferEvent, SnifferStats,
};
use teyvatme_core::delta::Keyed;
use teyvatme_core::good::Good;
use teyvatme_core::player_data::{ExportSettings, LoginParts, PlayerData};
use teyvatme_core::wish::hub::{WishEvent, take_wish_events};
use teyvatme_protocol::r#gen::protos::AvatarInfo;
use teyvatme_protocol::{
    CommandMatch, ConnectionPacket, GamePacket, GameSniffer, KeyState, PacketDirection,
    SocialProfile,
};
use tokio::sync::mpsc;

use super::anecdotes::Book;
use super::causes::{self, Cause, Causes};
use super::furnishings::Furnishings;
use super::pack::Pack;
use super::{commissions, events, expeditions};

/// What the export names as its source, in place of upstream's own name.
const SOURCE: &str = "Moongazer";

/// The game's UDP ports, which tell a frame's direction.
const GAME_PORTS: [u16; 2] = [22101, 22102];

/// The first and last words of the 20-byte datagram a client opens a
/// connection with, and of the server's answer to it.
const HANDSHAKE: [u32; 2] = [0xFF, 0xFFFF_FFFF];
const HANDSHAKE_ANSWER: [u32; 2] = [0x145, 0x1451_4545];
/// How long after a client's handshake the server's answer can come and
/// still be the answer to it.
const HANDSHAKE_ANSWER_WITHIN_MS: u64 = 10_000;

/// The twins' character ids, Aether's and Lumine's.
const TWINS: [u32; 2] = [10000005, 10000007];
/// A character the account owns, not one lent for a trial (upstream's `AVATAR_TYPE_FORMAL`).
const OWNED: u32 = 1;
/// Where the export carries the Traveler's twin, by character id: `Export`'s name for it.
#[cfg(test)]
pub(super) const TRAVELER_KEY: &str = "mg_traveler";
/// Where the export carries the bag's furnishings: `Export`'s name for them.
#[cfg(test)]
pub(super) const FURNISHINGS_KEY: &str = "mg_furnishings";

/// Upstream's export with Moongazer's own fields beside its own. Serialized as it is, so
/// upstream's numbers keep their form (a round trip through a JSON value would widen its f32s).
#[derive(serde::Serialize)]
struct Export<'a> {
    #[serde(flatten)]
    good: &'a Good,
    /// Which twin the Traveler is, by character id. Upstream knows it but names the Traveler
    /// only by element ("TravelerAnemo") or as "Traveler", so the pages could not show the
    /// Traveler's portrait.
    #[serde(rename = "mg_traveler", skip_serializing_if = "Option::is_none")]
    traveler: Option<u32>,
    /// The bag's furnishings, count by furnishing id.
    #[serde(rename = "mg_furnishings", skip_serializing_if = "Option::is_none")]
    furnishings: Option<BTreeMap<u32, u32>>,
}

pub struct Decoder {
    sniffer: GameSniffer,
    generation: u64,
    stats: SnifferStats,
    // teyvatme-core hands its events over on a tokio channel; both ends are
    // used from the one thread, so no runtime is involved.
    events_tx: mpsc::UnboundedSender<SnifferEvent>,
    events_rx: mpsc::UnboundedReceiver<SnifferEvent>,
    replacement: DataReplacement,
    player_data: PlayerData,
    /// The login's Travel Accounts book, kept up to date while playing.
    book: Option<Book>,
    commission_cities: HashMap<u32, u32>,
    progress: commissions::Progress,
    /// The login's Traveler, by character id, once its characters are in.
    traveler: Option<u32>,
    /// The login's events, which a one-event update is merged into.
    events: events::Events,
    furnishings: Furnishings,
    profiles: Profiles,
    causes: Causes,
    /// When a client's handshake last went by (unix milliseconds).
    handshake_ms: Option<u64>,
}

/// The login's profile cards by UID. Upstream keeps the newest 8 and drops the oldest, which is
/// the account's own from the login once 8 other players' came: the export lost the account's
/// picture, name card, birthday and signature until the next login.
#[derive(Default)]
struct Profiles(HashMap<u32, SocialProfile>);

impl Profiles {
    /// Takes the batch's cards; whether it had any.
    fn note(&mut self, classified: &[(u16, CommandMatch)]) -> bool {
        let mut any = false;
        for (_, found) in classified {
            if let CommandMatch::Profile(card) = found {
                self.0.insert(card.uid, card.clone());
                any = true;
            }
        }
        any
    }

    /// Puts the account's own card back in upstream's as the newest.
    fn keep_own(&self, player_data: &mut PlayerData) {
        if let Some(own) = player_data.account_uid().and_then(|uid| self.0.get(&uid)) {
            player_data.process_profile(own.clone());
        }
    }
}

/// What one frame did.
#[derive(Debug, Default)]
pub struct Fed {
    /// Account data was applied.
    pub data: bool,
    /// Commands were applied to the account: `data`, or only sections it
    /// does not count (exploration, events, the wardrobe).
    pub applied: bool,
    /// A new login's data replaced the account held so far.
    pub new_login: bool,
    /// A new connection began: the sniffer started over, or a handshake went
    /// by (unauthenticated, so only a hint that a login is under way).
    pub connection: bool,
    /// The sniffer started over: the connection the account was read from
    /// ended. Its data stays held until a new login's replaces it.
    pub reset: bool,
    /// The client said its version, which names the server: `CNREL…` is the
    /// Chinese client.
    pub chinese_client: Option<bool>,
    /// Commands decrypted with the session key went by: the game is being
    /// read, account data or not.
    pub session_traffic: bool,
    /// The login's key was given up on while the capture delivered only this
    /// PC's sends: only the compatible capture can read such a PC.
    pub one_way: bool,
    /// Wish history messages, for reading the wish history; the wish key
    /// among them is as good as a password, and is dropped unless that is on.
    pub wish: Vec<WishEvent>,
}

/// An export, with what the export left out and its keyed form (for telling
/// what changed between two).
pub struct Exported {
    pub json: String,
    /// Reasons and counts (`unknown_weapon: 2`) when entities the game data
    /// does not know were left out: the capture pack is older than the game.
    pub left_out: Option<String>,
    /// Only a save's, which compares it with the one before.
    pub keyed: Option<Keyed>,
    pub account: Account,
    /// The messages applied since the last export handed out with its own.
    pub causes: Vec<Cause>,
}

/// Who the export is of, for the connection panel.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub nickname: Option<String>,
    pub uid: Option<u32>,
    pub adventure_rank: Option<u32>,
}

impl Decoder {
    pub fn new(pack: Pack) -> Self {
        let sniffer = GameSniffer::new().set_initial_keys(pack.keys);
        let (events_tx, events_rx) = mpsc::unbounded_channel();
        Self {
            generation: sniffer.session_generation(),
            sniffer,
            stats: SnifferStats::default(),
            events_tx,
            events_rx,
            replacement: DataReplacement::default(),
            player_data: PlayerData::new(pack.game_data).with_game_data_sha(Some(&pack.data_id)),
            book: None,
            commission_cities: pack.commission_cities,
            progress: commissions::Progress::new(pack.commission_rewards),
            traveler: None,
            events: events::Events::default(),
            furnishings: Furnishings::default(),
            profiles: Profiles::default(),
            causes: Causes::default(),
            handshake_ms: None,
        }
    }

    /// When the game process started (unix milliseconds). The search for
    /// the key of a login whose first login this capture missed starts there.
    pub fn set_game_started(&mut self, started_ms: Option<u64>) {
        self.sniffer.set_game_started_ms(started_ms);
    }

    /// Takes one Ethernet frame, seen at `at_ms` (unix milliseconds).
    /// Recovering the session key happens in here and can take seconds.
    pub fn feed(&mut self, frame: Vec<u8>, at_ms: u64) -> Fed {
        let direction = decode::frame_direction(&frame, GAME_PORTS);
        self.stats.note_frame(0, direction);
        if let Some(handshake) = self.missed_handshake(&frame, direction, at_ms) {
            self.decode(handshake);
        }
        self.decode(frame);
        let mut fed = Fed::default();
        while let Ok(event) = self.events_rx.try_recv() {
            self.handle(event, at_ms, &mut fed);
        }
        fed.one_way = self.stats.one_way_login(self.sniffer.key_recovery_failed());
        fed
    }

    fn decode(&mut self, frame: Vec<u8>) {
        decode::decode_one_packet(
            &mut self.sniffer,
            &mut self.generation,
            frame,
            &self.events_tx,
            &mut self.stats,
        );
    }

    /// The client's handshake, when `frame` is the server's answer to one the
    /// capture did not deliver. Upstream starts over for a new connection only
    /// once it sees the client's handshake: a capture of the server's side
    /// alone (one PC's raw sockets, its game behind a tunnel adapter,
    /// 2026-12-01) read the first login and none after it.
    fn missed_handshake(
        &mut self,
        frame: &[u8],
        direction: Option<PacketDirection>,
        at_ms: u64,
    ) -> Option<Vec<u8>> {
        let words = connection_words(frame)?;
        match direction? {
            PacketDirection::Sent => {
                if words == HANDSHAKE {
                    self.handshake_ms = Some(at_ms);
                }
                None
            }
            PacketDirection::Received => {
                let delivered = self
                    .handshake_ms
                    .is_some_and(|at| at_ms.saturating_sub(at) <= HANDSHAKE_ANSWER_WITHIN_MS);
                if words != HANDSHAKE_ANSWER || delivered {
                    return None;
                }
                handshake_answered_by(frame)
            }
        }
    }

    fn handle(&mut self, event: SnifferEvent, at_ms: u64, fed: &mut Fed) {
        let (commands, report) = match event {
            SnifferEvent::SessionReset => {
                self.replacement.connection_reset();
                fed.connection = true;
                fed.reset = true;
                return;
            }
            SnifferEvent::Packet(GamePacket::Commands(commands), report) => (commands, report),
            SnifferEvent::Packet(GamePacket::Connection(connection), _) => {
                if matches!(
                    connection,
                    ConnectionPacket::HandshakeRequested | ConnectionPacket::HandshakeEstablished
                ) {
                    fed.connection = true;
                }
                return;
            }
        };
        let key = report.state;
        if key == KeyState::Session && !commands.is_empty() {
            fed.session_traffic = true;
        }
        let mut classified = expeditions::classify(&commands);
        commissions::fill_in(&mut classified, &commands, &self.commission_cities);
        // Wish history messages are not account data. The client's version
        // also says which server this is.
        for event in take_wish_events(&mut classified) {
            if let WishEvent::ClientVersion(version) = &event {
                fed.chinese_client = Some(version.starts_with("CN"));
            }
            fed.wish.push(event);
        }
        // Commands upstream recognised; `Flat` is what it did not.
        let read: Vec<u16> = classified
            .iter()
            .filter(|(_, found)| !matches!(found, CommandMatch::Flat(_)))
            .map(|(id, _)| *id)
            .collect();
        if !classified.is_empty() {
            let verdict = self.replacement.verdict_for_batch(key, &mut classified);
            match verdict {
                DataVerdict::Apply => {}
                // A new login: its data replaces the account held so far.
                DataVerdict::ReplaceThenApply => {
                    self.player_data.reset();
                    self.book = None;
                    self.progress.new_login();
                    self.traveler = None;
                    self.events.new_login();
                    self.furnishings.new_login();
                    self.profiles = Profiles::default();
                    self.causes.keep(false);
                    fed.new_login = true;
                }
                DataVerdict::Hold => return,
            }
            // After the replacement: the login's UID is the new data's.
            decode::adopt_login_uid(&mut self.player_data, &verdict, report);
            let cards = self.profiles.note(&classified);
            expeditions_by_character(&mut classified);
            for (id, found) in &classified {
                if let CommandMatch::Anecdotes(data) = found
                    && let Some(command) = commands.iter().find(|c| !c.sent && c.command_id == *id)
                {
                    self.book = Some(Book::new(data.clone(), &command.proto_data));
                }
                if let CommandMatch::Avatars(avatars) = found
                    && let Some(twin) = twin_of(avatars)
                {
                    self.traveler = Some(twin);
                }
            }
            self.furnishings.note(&classified);
            let player = &self.player_data;
            self.progress.teach(&mut classified, at_ms, || {
                player.gi_player().and_then(|player| player.ar)
            });
            self.events.merge(&mut classified);
            self.player_data.set_clock(at_ms / 1000);
            fed.applied = true;
            // One at a time, to tell which were applied: upstream's apply is
            // a plain loop over them.
            let withheld = causes::withheld(&classified);
            let mut applied = Vec::new();
            for (id, found) in classified {
                let kind = found.kind();
                if decode::apply_commands(&mut self.player_data, vec![(id, found)]).any() {
                    fed.data = true;
                    applied.push((id, kind));
                }
            }
            self.causes.note(at_ms, &commands, &applied, &withheld);
            if cards {
                self.profiles.keep_own(&mut self.player_data);
            }
        }
        // The book's notifies are nothing upstream reads (see anecdotes.rs).
        if key == KeyState::Session
            && let Some(book) = &mut self.book
        {
            let mut changed = false;
            for command in commands
                .iter()
                .filter(|c| !c.sent && !read.contains(&c.command_id))
            {
                if book.update(&command.proto_data) {
                    changed = true;
                    self.causes.note_book(at_ms, command);
                }
            }
            if changed {
                self.player_data.set_clock(at_ms / 1000);
                self.player_data.process_anecdotes(book.data());
                fed.applied = true;
                fed.data = true;
            }
        }
    }

    /// The login's UID, once its player data is in.
    pub fn uid(&self) -> Option<u32> {
        self.player_data.gi_player().and_then(|player| player.uid)
    }

    pub fn key(&self) -> KeyReport {
        KeyReport::of(&self.sniffer)
    }

    /// Frames from the server since the sniffer last started over.
    pub fn received_since_reset(&self) -> u64 {
        self.stats.frames_since_reset().1
    }

    /// Which parts of a login's data are held.
    pub fn login_parts(&self) -> LoginParts {
        self.player_data.login_parts()
    }

    /// Keeps the messages applied from now on (the login settled), or stops.
    pub fn keep_causes(&mut self, on: bool) {
        self.causes.keep(on);
    }

    /// The messages applied since they were last taken.
    pub fn take_causes(&mut self) -> Vec<Cause> {
        self.causes.take()
    }

    /// The account as a Leyline export saved at `now_ms`, or `None` until a
    /// login's characters and inventory are in.
    pub fn export(&self, now_ms: u64) -> Result<Option<Exported>> {
        self.export_with(now_ms, false)
    }

    /// As `export`, with its keyed form.
    pub fn export_keyed(&self, now_ms: u64) -> Result<Option<Exported>> {
        self.export_with(now_ms, true)
    }

    fn export_with(&self, now_ms: u64, keyed: bool) -> Result<Option<Exported>> {
        if !self.player_data.holds_account() {
            return Ok(None);
        }
        // Upstream's live_export, but the keyed form only when asked: it
        // writes out and parses the whole export once more. Without
        // `gi_chests` (upstream 1.18.8): tracker uploads only, never saved.
        let settings = ExportSettings {
            chests: false,
            ..ExportSettings::for_tracker()
        };
        let (mut good, report) = self.player_data.export_at(&settings, now_ms);
        self.player_data.sharing().strip(&mut good);
        let keyed = keyed.then(|| self.player_data.keyed(&good));
        let left_out = (!report.is_empty()).then(|| report.summary());
        good.source = SOURCE.to_owned();
        // What a tracker upload leaves out (upstream 1.18): a saved export is
        // not an upload, and upstream's own exports leave it off too.
        good.gi_off = None;
        let account = good
            .gi_player
            .as_ref()
            .map(|player| Account {
                nickname: player.nickname.clone(),
                uid: player.uid,
                adventure_rank: player.ar,
            })
            .unwrap_or_default();
        let uid = good.gi_player.as_ref().and_then(|player| player.uid);
        let export = Export {
            good: &good,
            traveler: self.traveler,
            furnishings: uid.and_then(|uid| self.furnishings.counts(uid)),
        };
        Ok(Some(Exported {
            json: serde_json::to_string(&export)?,
            left_out,
            keyed,
            account,
            causes: Vec::new(),
        }))
    }
}

/// Where an Ethernet frame's IPv4 header and its UDP header start, read as
/// `decode::frame_direction` reads them (one 802.1Q tag skipped).
fn udp_offsets(frame: &[u8]) -> Option<(usize, usize)> {
    let ip_at = if frame.get(12..14)? == [0x81, 0x00] {
        18
    } else {
        14
    };
    let ip = frame.get(ip_at..)?;
    if frame.get(ip_at - 2..ip_at)? != [0x08, 0x00] || ip.first()? >> 4 != 4 || *ip.get(9)? != 17 {
        return None;
    }
    Some((ip_at, ip_at + usize::from(ip[0] & 0x0f) * 4))
}

/// The first and last words of a frame's UDP payload when it is a 20-byte
/// connection datagram.
fn connection_words(frame: &[u8]) -> Option<[u32; 2]> {
    let (_, udp_at) = udp_offsets(frame)?;
    let udp = frame.get(udp_at..)?;
    if u16::from_be_bytes(*udp.get(4..6)?.first_chunk()?) != 8 + 20 {
        return None;
    }
    let payload = udp.get(8..28)?;
    Some([
        u32::from_be_bytes(*payload.first_chunk()?),
        u32::from_be_bytes(*payload.last_chunk()?),
    ])
}

/// The client's handshake `answer` replies to: its IPv4 addresses and UDP
/// ports swapped, a handshake for its payload.
fn handshake_answered_by(answer: &[u8]) -> Option<Vec<u8>> {
    let (ip_at, udp_at) = udp_offsets(answer)?;
    let mut frame = answer.to_vec();
    frame.get_mut(ip_at + 12..ip_at + 20)?.rotate_left(4);
    frame.get_mut(udp_at..udp_at + 4)?.rotate_left(2);
    // No UDP checksum, which IPv4 allows.
    frame.get_mut(udp_at + 6..udp_at + 8)?.fill(0);
    let mut payload = [0; 20];
    payload[..4].copy_from_slice(&HANDSHAKE[0].to_be_bytes());
    payload[16..].copy_from_slice(&HANDSHAKE[1].to_be_bytes());
    frame
        .get_mut(udp_at + 8..udp_at + 8 + 20)?
        .copy_from_slice(&payload);
    Some(frame)
}

/// Upstream takes every expedition notify for all characters' and replaces what it holds, but
/// the one the game sends as expeditions end lists only some (seen: five out went to one each
/// time). Each now goes in by its character, as upstream does with the ones sent; after a new
/// login's reset its whole list still lands whole.
fn expeditions_by_character(classified: &mut [(u16, CommandMatch)]) {
    for (_, found) in classified.iter_mut() {
        if let CommandMatch::Expeditions(list) = found {
            *found = CommandMatch::ExpeditionsSent(std::mem::take(list));
        }
    }
}

/// Which twin the account's Traveler is, by character id, if `avatars` has it.
fn twin_of(avatars: &[AvatarInfo]) -> Option<u32> {
    avatars
        .iter()
        .find(|avatar| avatar.avatar_type == OWNED && TWINS.contains(&avatar.avatar_id))
        .map(|avatar| avatar.avatar_id)
}

#[cfg(test)]
pub(super) mod tests {
    use teyvatme_game_data::AnimeGameData;
    use teyvatme_protocol::Expedition;
    use teyvatme_protocol::r#gen::protos::Item;

    use super::*;

    pub(in crate::capture) fn decoder() -> Decoder {
        Decoder::new(Pack {
            keys: HashMap::new(),
            game_data: AnimeGameData::new(),
            data_id: String::new(),
            commission_cities: HashMap::new(),
            commission_rewards: Vec::new(),
            item_names: Vec::new(),
        })
    }

    #[test]
    fn a_frame_that_is_not_game_traffic_brings_nothing_to_export() {
        let mut decoder = decoder();
        let fed = decoder.feed(vec![0; 64], 0);
        assert!(!fed.data && !fed.connection && !fed.one_way);
        assert!(decoder.export(0).unwrap().is_none());
    }

    const CLIENT: ([u8; 4], u16) = ([10, 0, 0, 2], 50000);
    const SERVER: ([u8; 4], u16) = ([10, 0, 0, 1], 22102);

    /// An Ethernet II / IPv4 / UDP frame, checksums left zero.
    fn udp_frame(from: ([u8; 4], u16), to: ([u8; 4], u16), payload: &[u8]) -> Vec<u8> {
        let udp_len = u16::try_from(8 + payload.len()).unwrap();
        let mut frame = vec![0; 12];
        frame.extend_from_slice(&[0x08, 0x00, 0x45, 0]);
        frame.extend_from_slice(&(20 + udp_len).to_be_bytes());
        frame.extend_from_slice(&[0, 0, 0x40, 0, 64, 17, 0, 0]);
        frame.extend_from_slice(&from.0);
        frame.extend_from_slice(&to.0);
        frame.extend_from_slice(&from.1.to_be_bytes());
        frame.extend_from_slice(&to.1.to_be_bytes());
        frame.extend_from_slice(&udp_len.to_be_bytes());
        frame.extend_from_slice(&[0, 0]);
        frame.extend_from_slice(payload);
        frame
    }

    /// A 20-byte connection datagram with `words` first and last.
    fn connection(words: [u32; 2], middle: u8) -> Vec<u8> {
        let mut payload = words[0].to_be_bytes().to_vec();
        payload.extend_from_slice(&[middle; 12]);
        payload.extend_from_slice(&words[1].to_be_bytes());
        payload
    }

    #[test]
    fn the_servers_answer_to_a_handshake_the_capture_missed_brings_that_handshake() {
        let mut decoder = decoder();
        let answer = udp_frame(SERVER, CLIENT, &connection(HANDSHAKE_ANSWER, 7));
        let handshake = decoder.missed_handshake(&answer, Some(PacketDirection::Received), 1_000);
        assert_eq!(
            handshake,
            Some(udp_frame(CLIENT, SERVER, &connection(HANDSHAKE, 0)))
        );
        // The same behind an 802.1Q tag.
        let tagged = |mut frame: Vec<u8>| {
            frame.splice(12..12, [0x81, 0x00, 0x00, 0x01]);
            frame
        };
        assert_eq!(
            decoder.missed_handshake(
                &tagged(answer.clone()),
                Some(PacketDirection::Received),
                1_000
            ),
            Some(tagged(udp_frame(CLIENT, SERVER, &connection(HANDSHAKE, 0))))
        );
        // No key yet, so upstream starts over on it at once; the answer alone
        // would not.
        assert!(decoder.feed(answer, 1_000).reset);
    }

    #[test]
    fn a_client_datagram_other_than_a_handshake_is_not_one_an_answer_replies_to() {
        let mut decoder = decoder();
        let disconnect = udp_frame(CLIENT, SERVER, &connection([0x194, 0x1941_9494], 0));
        let answer = udp_frame(SERVER, CLIENT, &connection(HANDSHAKE_ANSWER, 7));
        decoder.feed(disconnect, 1_000);
        assert!(decoder.feed(answer, 1_100).reset);
    }

    #[test]
    fn an_answer_to_a_handshake_the_capture_delivered_brings_no_other() {
        let mut decoder = decoder();
        let handshake = udp_frame(CLIENT, SERVER, &connection(HANDSHAKE, 0));
        let answer = udp_frame(SERVER, CLIENT, &connection(HANDSHAKE_ANSWER, 7));
        assert!(decoder.feed(handshake, 1_000).reset);
        assert!(!decoder.feed(answer.clone(), 1_100).reset);
        // One coming much later answers a handshake of its own.
        assert!(
            decoder
                .feed(answer, 1_000 + HANDSHAKE_ANSWER_WITHIN_MS + 1)
                .reset
        );
    }

    #[test]
    fn other_connection_datagrams_bring_no_handshake() {
        let mut decoder = decoder();
        // Disconnects, and another code the game sends both ways, seen in a
        // recording; then half an answer each way.
        for words in [
            [0x194, 0x1941_9494],
            [0x227, 0x2272_2727],
            [0x145, 0],
            [0, 0x1451_4545],
        ] {
            let frame = udp_frame(SERVER, CLIENT, &connection(words, 7));
            assert!(
                decoder
                    .missed_handshake(&frame, Some(PacketDirection::Received), 1_000)
                    .is_none()
            );
        }
        // A KCP segment that happens to start and end like an answer.
        let mut segment = connection(HANDSHAKE_ANSWER, 7);
        segment.insert(4, 0);
        let frame = udp_frame(SERVER, CLIENT, &segment);
        assert!(
            decoder
                .missed_handshake(&frame, Some(PacketDirection::Received), 1_000)
                .is_none()
        );
    }

    #[test]
    fn the_traveler_is_the_twin_the_account_owns() {
        let avatar = |id: u32, kind: u32| {
            let mut avatar = AvatarInfo::new();
            avatar.avatar_id = id;
            avatar.avatar_type = kind;
            avatar
        };
        let lumine = [
            avatar(10000046, OWNED),
            avatar(10000005, 2),
            avatar(10000007, OWNED),
        ];
        assert_eq!(twin_of(&lumine), Some(10000007));
        assert_eq!(twin_of(&[avatar(10000005, OWNED)]), Some(10000005));
        assert_eq!(twin_of(&[avatar(10000046, OWNED)]), None);
    }

    #[test]
    fn the_accounts_own_profile_card_outlasts_eight_others() {
        const UID: u32 = 100_000_001;
        let mut data = PlayerData::new(AnimeGameData::new());
        // An item's guid names its account's UID.
        let mut item = Item::new();
        item.guid = (u64::from(UID) << 32) | 1;
        item.item_id = 104002;
        item.set_material(Default::default());
        data.process_items(&[item]);
        let card = |uid: u32, name_card: u32| {
            let card = SocialProfile {
                uid,
                texts: vec!["Fake".to_owned()],
                name_card: Some(name_card),
                ..SocialProfile::default()
            };
            (1, CommandMatch::Profile(card))
        };
        let others = (1..=8).map(|n| card(UID + n, 210_002)).collect();
        let mut profiles = Profiles::default();
        for batch in [vec![card(UID, 210_001)], others] {
            let cards = profiles.note(&batch);
            decode::apply_commands(&mut data, batch);
            if cards {
                profiles.keep_own(&mut data);
            }
        }
        let name_card = data.gi_player().and_then(|player| player.name_card);
        assert_eq!(name_card, Some(210_001));
    }

    #[test]
    fn an_expedition_notify_of_one_character_keeps_the_others() {
        let expedition = |guid: u64, state: u32| Expedition {
            avatar_guid: guid,
            state,
            expedition_id: 101,
            hours: 20,
            start_time: 1_790_000_000,
            shorten_ratio: 0.0,
        };
        let mut data = PlayerData::new(AnimeGameData::new());
        let all = (1..=5).map(|guid| expedition(guid, 1)).collect();
        for list in [all, vec![expedition(3, 2)]] {
            let mut batch = vec![(1, CommandMatch::Expeditions(list))];
            expeditions_by_character(&mut batch);
            decode::apply_commands(&mut data, batch);
        }
        let out = data
            .gi_tasks(1_800_000_000)
            .and_then(|tasks| tasks.expeditions);
        assert_eq!(out.map(|out| out.len()), Some(5));
    }
}
