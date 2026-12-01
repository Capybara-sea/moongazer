// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Reading the wish history while auto sync runs, when the user turned it on
//! (off by default). Opening the game's wish history hands the game a key,
//! with which the app reads the history from the game's own API: each banner
//! from the newest record back to the first one already stored.
//!
//! The key is kept in memory only: never logged, never written, and sent
//! nowhere but the game's API. Upstream's hub tells the wish key from the
//! game's other keys, builds the link and says when to read (its
//! `Schedule`); the reading runs on a thread of its own.

use std::collections::HashMap;
use std::ops::Range;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use storage::Wish;
use teyvatme_core::wish::Banner;
use teyvatme_core::wish::api::{
    ApiRecord, FetchError, HttpError, HttpGet, HttpReply, LogClient, Pacing, Sleeper,
};
use teyvatme_core::wish::hub::{HubReceivers, Trigger, WishEvent, WishHub};
use teyvatme_core::wish::link::{PAGE_SIZE, WishKey};
use teyvatme_core::wish::sync::Schedule;

use super::pack::Pack;
use crate::desktop::Host;
use crate::wish_time::{parse_time, timezone};

/// How a read goes, after each page.
pub const PROGRESS_EVENT: &str = "wishes-progress";
/// A read ended.
pub const READ_EVENT: &str = "wishes-read";

/// More pages than any banner has: six months of wishes are a few hundred.
const MAX_PAGES: u32 = 2_000;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

/// The playable characters' avatar ids; the game data's others are test
/// bodies, never a wish.
const CHARACTER_IDS: Range<u32> = 10_000_000..11_000_000;

/// The item types as the API writes them, and as files in Chinese write them.
const CHARACTER: &str = "Character";
const WEAPON: &str = "Weapon";
const CHARACTER_CHS: &str = "\u{89d2}\u{8272}";
const WEAPON_CHS: &str = "\u{6b66}\u{5668}";

/// Item ids by English or Chinese name. The API sends its records without an
/// item id, the Chinese servers' too, and in English: upstream's link asks
/// for `lang=en`, and upstream fills its own files' ids from its game data
/// the same way. Files from Chinese tools name items in Chinese, often
/// without an id. Names match exactly. Other files name the id alone
/// (UIGF v4 lets a record leave out the rest; Snap Hutao's do).
pub struct ItemIds {
    characters: HashMap<String, u32>,
    weapons: HashMap<String, u32>,
    items: HashMap<u32, Item>,
}

/// What a record that names only its item id is given.
#[derive(Debug, PartialEq, Eq)]
pub struct Item {
    pub rank: u8,
    pub item_type: &'static str,
    /// In English, as the API names it.
    pub name: String,
}

impl ItemIds {
    pub(crate) fn from_pack(pack: &Pack) -> Self {
        Self::from_data(
            &pack.game_data,
            &pack.item_names_chs.characters,
            &pack.item_names_chs.weapons,
            &pack.item_ranks,
        )
    }

    pub fn from_data(
        game_data: &teyvatme_game_data::AnimeGameData,
        characters: &HashMap<u32, String>,
        weapons: &HashMap<u32, String>,
        ranks: &HashMap<u32, u8>,
    ) -> Self {
        fn pairs(names: &HashMap<u32, String>) -> impl Iterator<Item = (u32, &str)> {
            names.iter().map(|(id, name)| (*id, name.as_str()))
        }
        Self::new(
            game_data.characters().chain(pairs(characters)),
            game_data.weapons().chain(pairs(weapons)),
        )
        .with_items(game_data.characters(), game_data.weapons(), ranks)
    }

    /// From `(id, name)` pairs. A name with several ids keeps the lowest:
    /// the later ones are the game's trial or quest copies.
    pub fn new<'a>(
        characters: impl IntoIterator<Item = (u32, &'a str)>,
        weapons: impl IntoIterator<Item = (u32, &'a str)>,
    ) -> Self {
        fn by_name<'a>(pairs: impl IntoIterator<Item = (u32, &'a str)>) -> HashMap<String, u32> {
            let mut ids = HashMap::new();
            for (id, name) in pairs {
                ids.entry(name.to_owned())
                    .and_modify(|lowest: &mut u32| *lowest = (*lowest).min(id))
                    .or_insert(id);
            }
            ids
        }
        Self {
            characters: by_name(
                characters
                    .into_iter()
                    .filter(|(id, _)| CHARACTER_IDS.contains(id)),
            ),
            weapons: by_name(weapons),
            items: HashMap::new(),
        }
    }

    /// Adds every item with a known rank by id, named as the API names it.
    pub fn with_items<'a>(
        mut self,
        characters: impl IntoIterator<Item = (u32, &'a str)>,
        weapons: impl IntoIterator<Item = (u32, &'a str)>,
        ranks: &HashMap<u32, u8>,
    ) -> Self {
        let characters = characters
            .into_iter()
            .filter(|(id, _)| CHARACTER_IDS.contains(id))
            .map(|pair| (pair, CHARACTER));
        let weapons = weapons.into_iter().map(|pair| (pair, WEAPON));
        for ((id, name), item_type) in characters.chain(weapons) {
            if let Some(&rank) = ranks.get(&id) {
                let name = name.to_owned();
                self.items.insert(
                    id,
                    Item {
                        rank,
                        item_type,
                        name,
                    },
                );
            }
        }
        self
    }

    /// The item with id `id`, when the game data knows its rank.
    pub fn item(&self, id: u32) -> Option<&Item> {
        self.items.get(&id)
    }

    /// The id of the item a record names, by its `item_type`.
    pub fn id(&self, item_type: &str, name: &str) -> Option<u32> {
        match item_type {
            CHARACTER | CHARACTER_CHS => self.characters.get(name),
            WEAPON | WEAPON_CHS => self.weapons.get(name),
            _ => None,
        }
        .copied()
    }

    /// Fills in the item ids `wishes` came without, where the name is known.
    pub fn fill(&self, wishes: &mut [Wish]) {
        for wish in wishes.iter_mut().filter(|wish| wish.item_id == 0) {
            if let Some(id) = self.id(&wish.item_type, &wish.name) {
                wish.item_id = id;
            }
        }
    }
}

pub struct Reader {
    hub: WishHub,
    receivers: HubReceivers,
    schedule: Schedule,
    items: Option<Arc<ItemIds>>,
    on: bool,
    /// A read is running on its thread.
    busy: Arc<AtomicBool>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    uid: u32,
    /// The banners being read, in order, with the new records found so far
    /// and whether each is done.
    banners: Vec<BannerProgress>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BannerProgress {
    banner: Banner,
    added: usize,
    done: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReadEnd {
    uid: u32,
    /// New records by banner, for the banners finished.
    added: Vec<(Banner, usize)>,
    /// Why the read stopped early: `expired`, `busy`, `failed`,
    /// `otherAccount` or `stopped`.
    error: Option<&'static str>,
}

impl Reader {
    pub fn new(on: bool) -> Self {
        let (hub, receivers) = WishHub::new(Arc::new(|| {}));
        Self {
            hub,
            receivers,
            schedule: Schedule::default(),
            items: None,
            on,
            busy: Arc::default(),
        }
    }

    pub fn set_pack(&mut self, pack: &Pack) {
        self.items = Some(Arc::new(ItemIds::from_pack(pack)));
    }

    pub fn set_on(&mut self, on: bool) {
        self.on = on;
        if !on {
            self.hub.new_login();
        }
    }

    pub fn forward(&mut self, events: Vec<WishEvent>, uid: Option<u32>) {
        if self.on {
            self.hub.forward(events, uid);
        }
    }

    /// A new login, or sync stopped: the key goes, and a read under way stops.
    pub fn new_login(&self) {
        self.hub.new_login();
    }

    /// Takes the hub's triggers and starts a read when one is due.
    pub fn tick(&mut self, host: &Arc<Host>) {
        let now = Instant::now();
        while let Ok(trigger) = self.receivers.trigger_rx.try_recv() {
            match trigger {
                Trigger::NewKey => self.schedule.on_new_key(now),
                Trigger::Wish(banner) => self.schedule.on_wish(now, banner),
                Trigger::Cleared => self.schedule.clear(),
            }
        }
        if !self.on
            || self.busy.load(Ordering::Acquire)
            || !self.schedule.next_due().is_some_and(|due| due <= now)
        {
            return;
        }
        let banners = self.schedule.take_due(now);
        let key = self.receivers.key_rx.borrow().clone();
        let Some(key) = key.filter(|key| key.is_fresh(now)) else {
            return;
        };
        let Some(uid) = key.uid() else {
            return;
        };
        self.busy.store(true, Ordering::Release);
        let busy = self.busy.clone();
        let host = host.clone();
        let items = self.items.clone();
        let login = self.receivers.login_rx.clone();
        let key_tx = self.hub.key_sender();
        let spawned = std::thread::Builder::new()
            .name("moongazer-wishes".to_owned())
            .spawn(move || {
                let started = *login.borrow();
                let stopped = || *login.borrow() != started;
                let end = match tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                {
                    Ok(runtime) => {
                        runtime.block_on(read(&host, items.as_deref(), key, uid, &banners, stopped))
                    }
                    Err(_) => ReadEnd {
                        uid,
                        added: Vec::new(),
                        error: Some("failed"),
                    },
                };
                if end.error == Some("expired") {
                    key_tx.send_replace(None);
                }
                if end.error.is_none() {
                    let at = super::now_ms().to_string();
                    let _ = host.db().set_setting(&format!("wishes.readAt:{uid}"), &at);
                }
                host.emit(READ_EVENT, end);
                busy.store(false, Ordering::Release);
            });
        if spawned.is_err() {
            self.busy.store(false, Ordering::Release);
        }
    }
}

/// Reads `banners` of `uid`, storing each banner's new records once it is
/// read to the first one already stored.
async fn read(
    host: &Host,
    items: Option<&ItemIds>,
    key: WishKey,
    uid: u32,
    banners: &[Banner],
    stopped: impl Fn() -> bool,
) -> ReadEnd {
    let mut progress = Progress {
        uid,
        banners: banners
            .iter()
            .map(|&banner| BannerProgress {
                banner,
                added: 0,
                done: false,
            })
            .collect(),
    };
    let mut end = ReadEnd {
        uid,
        added: Vec::new(),
        error: None,
    };
    let Ok(http) = Http::new() else {
        end.error = Some("failed");
        return end;
    };
    let endpoint = key.endpoint().to_owned();
    let mut log = LogClient::new(http, endpoint, key, ThreadSleep, Pacing::default());
    host.emit(PROGRESS_EVENT, &progress);
    for (index, &banner) in banners.iter().enumerate() {
        log.next_banner();
        match read_banner(host, items, &mut log, uid, banner, &stopped, |added| {
            progress.banners[index].added = added;
            host.emit(PROGRESS_EVENT, &progress);
        })
        .await
        {
            Ok(added) => {
                tracing::info!(banner, added, "wish history: banner read");
                progress.banners[index].done = true;
                host.emit(PROGRESS_EVENT, &progress);
                end.added.push((banner, added));
            }
            Err(error) => {
                tracing::info!(banner, error, "wish history: reading stopped");
                end.error = Some(error);
                return end;
            }
        }
    }
    end
}

async fn read_banner(
    host: &Host,
    items: Option<&ItemIds>,
    log: &mut LogClient<Http, ThreadSleep>,
    uid: u32,
    banner: Banner,
    stopped: impl Fn() -> bool,
    mut on_page: impl FnMut(usize),
) -> Result<usize, &'static str> {
    let zone = timezone(u64::from(uid));
    let uid_text = uid.to_string();
    let mut new = Vec::new();
    let mut end_id = 0;
    for page in 1..=MAX_PAGES {
        if stopped() {
            return Err("stopped");
        }
        let read = log
            .page(banner, page, end_id)
            .await
            .map_err(|error| match error {
                FetchError::KeyExpired => "expired",
                FetchError::Throttled => "busy",
                FetchError::Failed(_) | FetchError::Refused { .. } => "failed",
            })?;
        let full = read.records.len() >= PAGE_SIZE as usize;
        if read.records.iter().any(|record| record.uid != uid_text) {
            return Err("otherAccount");
        }
        let mut wishes: Vec<Wish> = read
            .records
            .iter()
            .map(|record| wish(record, zone))
            .collect::<Option<_>>()
            .ok_or("failed")?;
        if let Some(ids) = items {
            ids.fill(&mut wishes);
        }
        let known = {
            let db = host.db();
            wishes
                .iter()
                .map(|wish| db.has_wish(u64::from(uid), wish.id))
                .collect::<anyhow::Result<Vec<_>>>()
                .map_err(|_| "failed")?
        };
        let met = known.iter().any(|&known| known);
        for (wish, known) in wishes.into_iter().zip(known) {
            end_id = wish.id;
            if !known {
                new.push(wish);
            }
        }
        on_page(new.len());
        if met || !full {
            break;
        }
    }
    if stopped() {
        return Err("stopped");
    }
    host.db()
        .add_wishes(u64::from(uid), &new)
        .map_err(|_| "failed")
}

/// A record as stored; `None` for one that cannot be read.
fn wish(record: &ApiRecord, timezone: i64) -> Option<Wish> {
    Some(Wish {
        id: record.id.parse().ok()?,
        gacha_type: record.gacha_type.parse().ok()?,
        item_id: record.item_id.parse().unwrap_or(0),
        name: record.name.clone(),
        item_type: record.item_type.clone(),
        rank: record.rank_type.parse().ok()?,
        time: parse_time(&record.time, timezone)?,
    })
}

/// The API's client: reqwest, as the updater and the icons use it.
struct Http(reqwest::Client);

impl Http {
    fn new() -> reqwest::Result<Self> {
        // reqwest is built without a crypto provider; the updater installs
        // ring, and whichever runs first does it.
        let _ = rustls::crypto::ring::default_provider().install_default();
        Ok(Self(
            reqwest::Client::builder()
                .timeout(REQUEST_TIMEOUT)
                .build()?,
        ))
    }
}

impl HttpGet for Http {
    fn get(&self, url: &reqwest::Url) -> impl Future<Output = Result<HttpReply, HttpError>> + Send {
        let request = self.0.get(url.clone());
        async move {
            // Errors without their URL: it carries the key.
            let response = request
                .send()
                .await
                .map_err(|err| HttpError::Unreachable(err.without_url().to_string()))?;
            let status = response.status();
            let body = response
                .bytes()
                .await
                .map_err(|err| HttpError::CutOff(err.without_url().to_string()))?;
            Ok(HttpReply {
                status: status.as_u16(),
                status_text: status.to_string(),
                body: body.to_vec(),
            })
        }
    }
}

/// The read has a thread of its own, so its waits just sleep.
struct ThreadSleep;

impl Sleeper for ThreadSleep {
    async fn sleep(&self, duration: Duration) {
        std::thread::sleep(duration);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids() -> ItemIds {
        ItemIds::new(
            [
                (10_000_002, "Test Hero"),
                (10_000_001, "Test Hero"),
                // A test body's name is not a wish's.
                (11_000_001, "Test Body"),
            ],
            [
                (11_506, "Test Blade"),
                (11_505, "Test Blade"),
                (12_301, "Test Hero"),
            ],
        )
    }

    #[test]
    fn a_name_gets_its_lowest_id_of_its_item_type() {
        let ids = ids();
        assert_eq!(ids.id("Character", "Test Hero"), Some(10_000_001));
        assert_eq!(ids.id("Weapon", "Test Hero"), Some(12_301));
        assert_eq!(ids.id("Weapon", "Test Blade"), Some(11_505));
        assert_eq!(ids.id(CHARACTER_CHS, "Test Hero"), Some(10_000_001));
        assert_eq!(ids.id(WEAPON_CHS, "Test Blade"), Some(11_505));
        assert_eq!(ids.id("Character", "Test Body"), None);
        assert_eq!(ids.id("Character", "test hero"), None);
        assert_eq!(ids.id("Material", "Test Hero"), None);
    }

    #[test]
    fn only_wishes_without_an_item_id_are_filled_in() {
        let wish = |item_id, name: &str| Wish {
            id: 1,
            gacha_type: 301,
            item_id,
            name: name.to_owned(),
            item_type: "Weapon".to_owned(),
            rank: 4,
            time: 0,
        };
        let mut wishes = [
            wish(0, "Test Blade"),
            wish(11_999, "Test Blade"),
            wish(0, "Newer Blade"),
        ];
        ids().fill(&mut wishes);
        let filled: Vec<u32> = wishes.iter().map(|w| w.item_id).collect();
        assert_eq!(filled, [11_505, 11_999, 0]);
    }
}
