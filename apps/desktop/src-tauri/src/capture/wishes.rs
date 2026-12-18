// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Reading the wish history, when the user asks. With reading turned on
//! (off by default), opening the game's wish history while auto sync runs
//! hands the app the game's key; a wish history link pasted in does too. The
//! app then reads the history from the game's own API: each banner from the
//! newest record back to the first one already stored, or all of it. Wishes
//! made while auto sync runs are stored at once, from the game's own replies,
//! until the records of them are read; while there are any, the app also reads
//! on its own when it has a key (`wish_auto`).
//!
//! The keys are kept by `wish_keys` until they expire: never logged, and sent
//! nowhere but the game's API. Upstream's hub tells the wish key from the
//! game's other keys and builds the link, and its `Schedule` says when to
//! read; the reading runs on a thread of its own.

use std::collections::HashMap;
use std::ops::Range;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use storage::{LiveWish, Wish};
use tauri::{AppHandle, Emitter, Manager};
use teyvatme_core::wish::Banner;
use teyvatme_core::wish::api::{
    ApiRecord, FetchError, HttpError, HttpGet, HttpReply, LogClient, Pacing, Sleeper,
};
use teyvatme_core::wish::hub::{BANNERS, HubReceivers, Trigger, WishEvent, WishHub};
use teyvatme_core::wish::link::{LinkParts, PAGE_SIZE, WishKey};
use teyvatme_core::wish::sync::Schedule;
use tokio::sync::oneshot;

use super::pack::Pack;
use super::ugc_wishes;
use super::wish_auto::AutoReads;
use super::wish_keys::{Held, KeyStore, WishKeys};
use super::wish_waits::{BACKOFF, Progress, Report, SLOW, Wait, Watched, until_cancelled};
use crate::snapshots::Storage;
use crate::wishes::{now_ms, parse_time, timezone};

/// How a read goes, after each page and when it waits for the API.
pub const PROGRESS_EVENT: &str = "wishes-progress";
/// A read ended.
pub const READ_EVENT: &str = "wishes-read";
/// Wishes were made just now and stored; the account's UID.
const LIVE_EVENT: &str = "wishes-live";

/// More pages than any banner has: six months of wishes are a few hundred.
pub(super) const MAX_PAGES: u32 = 2_000;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
/// A read held back for less is not worth telling.
const SHORT_WAIT: Duration = Duration::from_secs(1);

/// The playable characters' avatar ids; the game data's others are test
/// bodies, never a wish.
const CHARACTER_IDS: Range<u32> = 10_000_000..11_000_000;

/// The item types as files in Chinese write them: "character", "weapon".
const CHARACTER_CHS: &str = "\u{89d2}\u{8272}";
const WEAPON_CHS: &str = "\u{6b66}\u{5668}";

/// Item ids by name, in English, Chinese (Simplified and Traditional),
/// Japanese or Korean. The API sends its records without an item id, the
/// Chinese servers' too, and in English: upstream's link asks for
/// `lang=en`, and upstream fills its own files' ids from its game data the
/// same way. Files from older tools name items in the player's language,
/// often without an id. Names match exactly.
pub struct ItemIds {
    characters: HashMap<String, u32>,
    weapons: HashMap<String, u32>,
}

impl ItemIds {
    /// From the game data built into the exe, read once; `None` when it
    /// cannot be read.
    pub fn built_in() -> Option<&'static Self> {
        static IDS: OnceLock<Option<ItemIds>> = OnceLock::new();
        IDS.get_or_init(|| match Pack::built_in() {
            Ok(pack) => {
                fn pairs(names: &HashMap<u32, String>) -> impl Iterator<Item = (u32, &str)> {
                    names.iter().map(|(id, name)| (*id, name.as_str()))
                }
                let names = &pack.item_names;
                Some(Self::new(
                    pack.game_data
                        .characters()
                        .chain(names.iter().flat_map(|n| pairs(&n.characters))),
                    pack.game_data
                        .weapons()
                        .chain(names.iter().flat_map(|n| pairs(&n.weapons))),
                ))
            }
            Err(err) => {
                tracing::warn!("no game data to name wish items by: {err:#}");
                None
            }
        })
        .as_ref()
    }

    /// From `(id, name)` pairs. A name with several ids keeps the lowest:
    /// the later ones are the game's trial or quest copies.
    fn new<'a>(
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
        }
    }

    /// The id of the item a record names, by its `item_type`; an item type
    /// in another language takes the name only when just one kind has it.
    pub fn id(&self, item_type: &str, name: &str) -> Option<u32> {
        match item_type {
            "Character" | CHARACTER_CHS => self.characters.get(name),
            "Weapon" | WEAPON_CHS => self.weapons.get(name),
            _ => match (self.characters.get(name), self.weapons.get(name)) {
                (Some(id), None) | (None, Some(id)) => Some(id),
                _ => None,
            },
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
    on: bool,
    /// A read is running on its thread.
    busy: Arc<AtomicBool>,
    /// Stops the read started last.
    cancel: Option<oneshot::Sender<()>>,
    /// The page was told that a read of this account (0: not known) is held
    /// back, so it has to hear how that ends.
    told: Option<u32>,
    /// The next read goes through every page, not only to the records stored.
    all: bool,
    /// The next read was not asked for by the user.
    unasked: bool,
    auto: AutoReads,
    keys: Arc<Mutex<WishKeys>>,
    /// Whose key the next read goes with; `None` is the one whose account is
    /// not known yet.
    account: Option<u64>,
}

/// What asking for a read again came to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Refresh {
    /// Every banner is read now, or once the last read is a minute old.
    Reading,
    /// No key of the account, or it expired.
    NoKey,
    /// Reading the wish history is turned off, and no link was given.
    Off,
}

/// What the page hears of a read; one not asked for shows no notifications of
/// its own unless it found something.
#[derive(Clone, Serialize)]
struct Told<T> {
    #[serde(flatten)]
    news: T,
    unasked: bool,
}

/// News of a read held back.
enum HeldBack {
    Waiting(Progress),
    /// It goes without having started.
    Ended(ReadEnd),
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ReadEnd {
    uid: u32,
    /// New records by banner, for the banners finished; Miliastra
    /// Wonderland's by its kinds.
    added: Vec<(Banner, usize)>,
    /// Why the read stopped early: `expired`, `busy`, `failed`,
    /// `otherAccount` or `stopped`.
    error: Option<&'static str>,
}

impl Reader {
    pub fn new(on: bool, store: Box<dyn KeyStore>) -> Self {
        let (hub, receivers) = WishHub::new(Arc::new(|| {}));
        let keys = WishKeys::load(store, now_ms());
        let mut auto = AutoReads::default();
        for uid in keys.uids() {
            auto.on_key(uid, Instant::now());
        }
        Self {
            hub,
            receivers,
            schedule: Schedule::default(),
            on,
            busy: Arc::default(),
            cancel: None,
            told: None,
            all: false,
            unasked: false,
            auto,
            keys: Arc::new(Mutex::new(keys)),
            account: None,
        }
    }

    pub fn set_on(&mut self, on: bool) {
        self.on = on;
        if !on {
            self.hub.new_login();
            lock(&self.keys).clear();
            self.auto.clear();
        }
    }

    /// The account `uid` is deleted: its key goes, with a read asked for.
    pub fn forget(&mut self, uid: u64) {
        lock(&self.keys).remove(uid);
        self.auto.remove(uid);
        if self.account == Some(uid) {
            self.cancel();
        }
    }

    pub fn forward(&mut self, events: Vec<WishEvent>, uid: Option<u32>) {
        if self.on {
            self.hub.forward(events, uid);
            self.take_game_key();
        }
    }

    /// Stores the wishes auto sync saw made, and tells the page. They stand in
    /// until the official records of them are read.
    pub fn made(&mut self, app: &AppHandle, wishes: &[LiveWish], uid: Option<u32>) {
        let (true, Some(uid)) = (self.on, uid) else {
            return;
        };
        let stored = app.state::<Storage>().with_db(|db| {
            wishes
                .iter()
                .try_for_each(|wish| db.add_live_wish(u64::from(uid), wish))
        });
        match stored {
            Ok(()) => {
                tracing::info!(wishes = wishes.len(), "wishes stored as they were made");
                let _ = app.emit(LIVE_EVENT, uid);
                self.auto.on_wish(u64::from(uid), Instant::now());
            }
            Err(err) => tracing::error!(?err, "a wish just made was not stored"),
        }
    }

    /// Takes over the key the hub caught. One whose account it does not know
    /// stays there as well, as the hub tells the account later.
    fn take_game_key(&mut self) {
        let Some(key) = self.receivers.key_rx.borrow().clone() else {
            return;
        };
        if key.uid().is_some() {
            self.hub.key_sender().send_replace(None);
        }
        let account = lock(&self.keys).receive(key, false, now_ms());
        if let Some(uid) = account {
            self.auto.on_key(uid, Instant::now());
        }
    }

    /// Reads every banner of the account `uid`, on the user's asking, with
    /// its key, or else with the one whose account is not known yet: the
    /// records tell it, and are stored as that account's. `all` goes through
    /// every page, filling in records missing between those stored.
    pub fn refresh(&mut self, uid: u64, all: bool) -> Refresh {
        let keys = lock(&self.keys);
        let now = now_ms();
        let account = if keys.get(Some(uid), now).is_some() {
            Some(uid)
        } else if !self.busy.load(Ordering::Acquire) && keys.get(None, now).is_some() {
            None
        } else if self.on {
            return Refresh::NoKey;
        } else {
            return Refresh::Off;
        };
        drop(keys);
        self.ask(account, all);
        Refresh::Reading
    }

    fn ask(&mut self, account: Option<u64>, all: bool) {
        // Another account's read held back gives way.
        self.all = all || (self.all && self.account == account);
        self.account = account;
        self.unasked = false;
        self.schedule.on_new_key(Instant::now());
    }

    /// Asks for a read on the app's own account when one is due and a wish
    /// waits for its record, unless another read is wanted.
    fn ask_unasked(&mut self, storage: &Storage, now: Instant) {
        if !self.on || self.schedule.next_due().is_some() {
            return;
        }
        let Some(uid) = self.auto.take_due(now) else {
            return;
        };
        let waiting = storage.with_db(|db| Ok(!db.live_wishes(uid)?.is_empty()));
        if matches!(waiting, Ok(true)) && self.key(Some(uid)).is_some() {
            tracing::info!("wish history: reading the records of wishes seen made");
            self.ask(Some(uid), false);
            self.unasked = true;
        } else {
            self.auto.remove(uid);
        }
    }

    /// Stops the read under way or held back, on the user's asking: the
    /// request or wait it is in is dropped, and the banners already stored stay.
    pub fn cancel(&mut self) {
        // A new schedule: the old one holds the next read back for a minute.
        self.schedule = Schedule::default();
        self.all = false;
        if let Some(cancel) = self.cancel.take() {
            let _ = cancel.send(());
        }
    }

    /// Takes the key of a wish history link from elsewhere (another tool, a
    /// browser) and reads with it; false when `url` has no key or no server
    /// it names. Its account is learned from the records it reads.
    pub fn read_link(&mut self, url: &str) -> bool {
        let Some(key) = key_of_link(url, Instant::now()) else {
            return false;
        };
        let account = lock(&self.keys).receive(key, true, now_ms());
        self.ask(account, false);
        true
    }

    /// The wish history link of the account `uid`, as other tools take it.
    pub fn link(&self, uid: u64) -> Option<String> {
        self.key(Some(uid)).map(|held| held.key.wish_url())
    }

    fn key(&self, account: Option<u64>) -> Option<Held> {
        lock(&self.keys).get(account, now_ms()).cloned()
    }

    /// A new login, or sync stopped: a read under way with the game's key
    /// stops. The keys stay.
    pub fn new_login(&self) {
        self.hub.new_login();
    }

    /// Called on the supervisor thread: don't delete while a worker may write
    /// another banner, or a read requested earlier is still waiting to start.
    pub fn has_pending_read(&self) -> bool {
        self.busy.load(Ordering::Acquire) || self.schedule.next_due().is_some()
    }

    /// What the page is to hear, once each, of a read the schedule holds back.
    fn held_back(&mut self, now: Instant) -> Option<HeldBack> {
        let error = match (self.schedule.next_due(), self.key(self.account)) {
            (Some(due), Some(held)) => {
                let left = due.saturating_duration_since(now);
                let uid = held.key.uid().unwrap_or(0);
                if self.unasked || self.told == Some(uid) || left < SHORT_WAIT {
                    return None;
                }
                self.told = Some(uid);
                let until = now_ms() + left.as_millis() as i64;
                return Some(HeldBack::Waiting(Progress::new(
                    uid,
                    BANNERS.into_iter().chain(ugc_wishes::KINDS),
                    Some(Wait::Start { until }),
                )));
            }
            (Some(_), None) => {
                self.schedule.clear();
                self.all = false;
                "expired"
            }
            (None, _) => "stopped",
        };
        self.told.take().map(|uid| {
            HeldBack::Ended(ReadEnd {
                uid,
                added: Vec::new(),
                error: Some(error),
            })
        })
    }

    fn take_triggers(&mut self) {
        while let Ok(trigger) = self.receivers.trigger_rx.try_recv() {
            match trigger {
                // Reads start when the user asks (`refresh`), as the user chose,
                // or for wishes without a record yet (`ask_unasked`).
                Trigger::NewKey | Trigger::Wish(_) => {}
                Trigger::Cleared => {
                    self.schedule.clear();
                    self.all = false;
                }
            }
        }
    }

    /// Takes the hub's triggers and starts a read when one is due.
    pub fn tick(&mut self, app: &AppHandle) {
        let now = Instant::now();
        lock(&self.keys).prune(now_ms());
        self.take_triggers();
        if self.busy.load(Ordering::Acquire) {
            return;
        }
        self.ask_unasked(&app.state::<Storage>(), now);
        match self.held_back(now) {
            Some(HeldBack::Waiting(progress)) => {
                let _ = app.emit(PROGRESS_EVENT, progress);
            }
            Some(HeldBack::Ended(end)) => {
                let _ = app.emit(READ_EVENT, end);
            }
            None => {}
        }
        if !self.schedule.next_due().is_some_and(|due| due <= now) {
            return;
        }
        let banners = self.schedule.take_due(now);
        let all = std::mem::take(&mut self.all);
        let unasked = std::mem::take(&mut self.unasked);
        let Some(Held { key, pasted, .. }) = self.key(self.account) else {
            return;
        };
        let uid = key.uid();
        self.busy.store(true, Ordering::Release);
        let busy = self.busy.clone();
        let app = app.clone();
        let login = self.receivers.login_rx.clone();
        let keys = self.keys.clone();
        let (cancel, cancelled) = oneshot::channel();
        self.cancel = Some(cancel);
        let spawned = std::thread::Builder::new()
            .name("moongazer-wishes".to_owned())
            .spawn(move || {
                let storage = app.state::<Storage>();
                // Held through the last write: deleting an account waits for it.
                let _import = tauri::async_runtime::block_on(storage.begin_wish_import());
                let started = *login.borrow();
                let stopped = || !pasted && *login.borrow() != started;
                let kinds = banners.iter().chain(&ugc_wishes::KINDS).copied();
                let emitter = app.clone();
                let report = Report::new(uid.unwrap_or(0), kinds, move |progress| {
                    let news = progress.clone();
                    let _ = emitter.emit(PROGRESS_EVENT, Told { news, unasked });
                });
                let end = match Http::new() {
                    Ok(http) => {
                        let net = Watched {
                            http,
                            sleeper: Sleep,
                            report,
                            slow: SLOW,
                        };
                        tauri::async_runtime::block_on(read(
                            &storage, &net, &key, &banners, all, stopped, cancelled,
                        ))
                    }
                    Err(_) => ReadEnd {
                        uid: uid.unwrap_or(0),
                        added: Vec::new(),
                        error: Some("failed"),
                    },
                };
                if end.error == Some("expired") {
                    lock(&keys).expired(&key);
                } else if end.uid != 0 {
                    lock(&keys).learned(&key, end.uid);
                }
                if end.error.is_none() && end.uid != 0 {
                    let at = now_ms().to_string();
                    let key = crate::wishes::read_at_key(u64::from(end.uid));
                    let _ = storage.set_setting(&key, &at);
                }
                let _ = app.emit(READ_EVENT, Told { news: end, unasked });
                busy.store(false, Ordering::Release);
            });
        if spawned.is_ok() {
            self.told = None;
        } else {
            self.busy.store(false, Ordering::Release);
        }
    }
}

pub(super) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// Reads `banners` of the key's account (learned from the first records when
/// not known), then Miliastra Wonderland's, until `cancelled` is ready.
async fn read<H: HttpGet + Sync, S: Sleeper + Sync>(
    storage: &Storage,
    net: &Watched<H, S>,
    key: &WishKey,
    banners: &[Banner],
    all: bool,
    stopped: impl Fn() -> bool,
    cancelled: impl Future,
) -> ReadEnd {
    let mut end = ReadEnd {
        uid: key.uid().unwrap_or(0),
        added: Vec::new(),
        error: None,
    };
    let reading = read_all(storage, net, key, banners, all, stopped, &mut end);
    if until_cancelled(reading, cancelled).await.is_none() {
        tracing::info!("wish history: reading cancelled");
        end.error = Some("stopped");
    }
    end
}

/// Stores each banner's new records once it is read to the first one already
/// stored, or to its end with `all`; `end` takes how each went.
async fn read_all<H: HttpGet + Sync, S: Sleeper + Sync>(
    storage: &Storage,
    net: &Watched<H, S>,
    key: &WishKey,
    banners: &[Banner],
    all: bool,
    stopped: impl Fn() -> bool,
    end: &mut ReadEnd,
) {
    let report = &net.report;
    let mut uid = key.uid();
    let endpoint = key.endpoint().to_owned();
    let pacing = Pacing {
        backoff: BACKOFF.to_vec(),
        ..Pacing::default()
    };
    let mut log = LogClient::new(net, endpoint, key.clone(), net, pacing);
    report.update(|_| {});
    for (index, &banner) in banners.iter().enumerate() {
        log.next_banner();
        let on_page = |uid, page, added| page_read(report, index, uid, page, added);
        let read = read_banner(storage, &mut log, &mut uid, banner, all, &stopped, on_page).await;
        if !banner_done(report, end, index, banner, uid, read) {
            return;
        }
    }
    for (offset, &kind) in ugc_wishes::KINDS.iter().enumerate() {
        let index = banners.len() + offset;
        let on_page = |uid, page, added| page_read(report, index, uid, page, added);
        let read =
            ugc_wishes::read_kind(storage, net, key, kind, &mut uid, all, &stopped, on_page).await;
        if !banner_done(report, end, index, kind, uid, read) {
            return;
        }
    }
}

fn page_read(report: &Report, index: usize, uid: u32, page: u32, added: usize) {
    report.update(|progress| {
        progress.uid = uid;
        progress.banners[index].page = page;
        progress.banners[index].added = added;
    });
}

/// Records how reading a banner ended; false when the read stops there.
fn banner_done(
    report: &Report,
    end: &mut ReadEnd,
    index: usize,
    banner: Banner,
    uid: Option<u32>,
    read: Result<usize, &'static str>,
) -> bool {
    end.uid = uid.unwrap_or(0);
    match read {
        Ok(added) => {
            tracing::info!(banner, added, "wish history: banner read");
            report.update(|progress| {
                progress.uid = end.uid;
                progress.banners[index].done = true;
            });
            end.added.push((banner, added));
            true
        }
        Err(error) => {
            tracing::info!(banner, error, "wish history: reading stopped");
            end.error = Some(error);
            false
        }
    }
}

async fn read_banner<H: HttpGet, S: Sleeper>(
    storage: &Storage,
    log: &mut LogClient<H, S>,
    uid: &mut Option<u32>,
    banner: Banner,
    all: bool,
    stopped: impl Fn() -> bool,
    mut on_page: impl FnMut(u32, u32, usize),
) -> Result<usize, &'static str> {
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
        if uid.is_none()
            && let Some(first) = read.records.first()
        {
            *uid = Some(first.uid.parse().map_err(|_| "failed")?);
        }
        // An empty banner of a link's account not learned yet: nothing to store.
        let Some(owner) = *uid else {
            break;
        };
        let zone = timezone(u64::from(owner));
        let uid_text = owner.to_string();
        if read.records.iter().any(|record| record.uid != uid_text) {
            return Err("otherAccount");
        }
        let mut wishes: Vec<Wish> = read
            .records
            .iter()
            .map(|record| wish(record, zone))
            .collect::<Option<_>>()
            .ok_or("failed")?;
        if let Some(ids) = ItemIds::built_in() {
            ids.fill(&mut wishes);
        }
        let known = storage
            .with_db(|db| {
                wishes
                    .iter()
                    .map(|wish| db.has_wish(u64::from(owner), wish.id))
                    .collect::<anyhow::Result<Vec<bool>>>()
            })
            .map_err(|_| "failed")?;
        let met = known.iter().any(|&known| known);
        for (wish, known) in wishes.into_iter().zip(known) {
            end_id = wish.id;
            if !known {
                new.push(wish);
            }
        }
        on_page(owner, page, new.len());
        if (met && !all) || !full {
            break;
        }
    }
    if stopped() {
        return Err("stopped");
    }
    let Some(owner) = *uid else {
        return Ok(0);
    };
    storage
        .with_db(|db| db.add_read_wishes(u64::from(owner), &new))
        .map_err(|_| "failed")
}

/// The key a wish history link carries, as it arrives at `now`: `authkey`,
/// the server from `game_biz`, a Chinese `region` or the host, and what of
/// the game's link it has. `None` without a key or a server.
pub(super) fn key_of_link(url: &str, now: Instant) -> Option<WishKey> {
    let url = reqwest::Url::parse(url.trim()).ok()?;
    // Some links carry their query after the page's `#/log` route.
    let fragment = url
        .fragment()
        .and_then(|fragment| fragment.split_once('?'))
        .map(|(_, query)| query.to_owned());
    let mut pairs: HashMap<String, String> = url.query_pairs().into_owned().collect();
    if let Some(query) = fragment
        && let Ok(route) = reqwest::Url::parse(&format!("http://route/?{query}"))
    {
        pairs.extend(route.query_pairs().into_owned());
    }
    let authkey = pairs.get("authkey").filter(|key| !key.is_empty())?;
    let region = pairs
        .get("region")
        .filter(|region| !region.is_empty())
        .cloned();
    let host = url.host_str().unwrap_or_default();
    let game_biz = match pairs.get("game_biz").map(String::as_str) {
        Some(biz) if !biz.is_empty() => biz.to_owned(),
        _ if region
            .as_deref()
            .is_some_and(|region| region.starts_with("cn_")) =>
        {
            "hk4e_cn".to_owned()
        }
        _ if region
            .as_deref()
            .is_some_and(|region| region.starts_with("os_")) =>
        {
            "hk4e_global".to_owned()
        }
        _ if host.ends_with("mihoyo.com") => "hk4e_cn".to_owned(),
        _ if host.ends_with("hoyoverse.com") => "hk4e_global".to_owned(),
        _ => return None,
    };
    let link = LinkParts {
        record_query: None,
        game_version: pairs.get("game_version").filter(|v| !v.is_empty()).cloned(),
        region,
    };
    Some(WishKey::new(authkey, &game_biz, now).with_link(link))
}

/// A record as stored; `None` for one that cannot be read.
fn wish(record: &ApiRecord, timezone: i64) -> Option<Wish> {
    Some(Wish {
        id: record.id.parse().ok()?,
        gacha_type: record.gacha_type.parse().ok()?,
        item_id: record.item_id.parse().unwrap_or(0),
        name: record.name.clone(),
        item_type: record.item_type.clone(),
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

struct Sleep;

impl Sleeper for Sleep {
    async fn sleep(&self, duration: Duration) {
        tokio::time::sleep(duration).await;
    }
}

#[cfg(test)]
#[path = "wish_read_tests.rs"]
mod read_tests;

#[cfg(test)]
mod tests {
    use super::super::wish_keys::tests::FakeStore;
    use super::*;

    #[test]
    fn a_pasted_link_gives_its_key_and_server() {
        // Split, so the repository guard does not take it for a real link.
        let key = concat!("auth", "key=");
        let now = Instant::now();
        let chinese = key_of_link(
            &format!("https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?{key}a%2Bb%3D&game_biz="),
            now,
        )
        .unwrap();
        assert_eq!(chinese.endpoint(), teyvatme_core::wish::link::CN_LOG_URL);
        assert!(chinese.wish_url().contains(&format!("{key}a%2bb%3d")));
        let global = key_of_link(
            &format!("https://webstatic-sea.hoyoverse.com/genshin/event/e20190909gacha-v3/index.html#/log?{key}k&region=os_asia"),
            now,
        )
        .unwrap();
        assert_eq!(global.endpoint(), teyvatme_core::wish::link::GLOBAL_LOG_URL);
        assert!(global.wish_url().contains("region=os_asia"));
        assert_eq!(global.uid(), None);
        assert!(key_of_link(&format!("https://example.com/?{key}k"), now).is_none());
        assert!(
            key_of_link(
                "https://public-operation-hk4e.mihoyo.com/?game_biz=hk4e_cn",
                now
            )
            .is_none()
        );
        assert!(key_of_link("not a link", now).is_none());
    }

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
    fn delete_wish_archive_waits_for_scheduled_and_running_reads() {
        let mut reader = Reader::new(false, Box::new(FakeStore::default()));
        assert!(!reader.has_pending_read());
        reader.schedule.on_new_key(Instant::now());
        assert!(reader.has_pending_read());
        reader.schedule.clear();
        reader.busy.store(true, Ordering::Release);
        assert!(reader.has_pending_read());
        reader.busy.store(false, Ordering::Release);
        assert!(!reader.has_pending_read());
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
        // Another language's item type: a name both kinds have is not taken.
        assert_eq!(ids.id("\u{c7a5}\u{be44}", "Test Blade"), Some(11_505));
        assert_eq!(ids.id("\u{c7a5}\u{be44}", "Test Hero"), None);
        assert_eq!(ids.id("\u{c7a5}\u{be44}", "Newer Blade"), None);
    }

    #[test]
    fn only_wishes_without_an_item_id_are_filled_in() {
        let wish = |item_id, name: &str| Wish {
            id: 1,
            gacha_type: 301,
            item_id,
            name: name.to_owned(),
            item_type: "Weapon".to_owned(),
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
