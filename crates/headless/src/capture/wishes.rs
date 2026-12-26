// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Reading the wish history, when the user asks. With reading turned on
//! (off by default), opening the game's wish history while auto sync runs
//! hands the app the game's key; a wish history link pasted in does too. The
//! app then reads the history from the game's own API: each banner from the
//! newest record back to the first one already stored, or all of it.
//!
//! The key is kept in memory only: never logged, never written, and sent
//! nowhere but the game's API. Upstream's hub tells the wish key from the
//! game's other keys, builds the link and says when to read (its
//! `Schedule`); the reading runs on a thread of its own.

use std::collections::HashMap;
use std::ops::Range;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::Serialize;
use storage::{LiveWish, Wish};
use teyvatme_core::wish::Banner;
use teyvatme_core::wish::api::{
    ApiRecord, FetchError, HttpError, HttpGet, HttpReply, LogClient, Pacing, Sleeper,
};
use teyvatme_core::wish::hub::{HubReceivers, Trigger, WishEvent, WishHub};
use teyvatme_core::wish::link::{LinkParts, PAGE_SIZE, WishKey};
use teyvatme_core::wish::sync::Schedule;

use super::pack::Pack;
use super::ugc_wishes;
use crate::desktop::Host;
use crate::wish_time::{parse_time, timezone};

/// How a read goes, after each page.
pub const PROGRESS_EVENT: &str = "wishes-progress";
/// A read ended.
pub const READ_EVENT: &str = "wishes-read";

/// More pages than any banner has: six months of wishes are a few hundred.
pub(super) const MAX_PAGES: u32 = 2_000;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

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
    pub(crate) fn from_pack(pack: &Pack) -> Self {
        Self::from_data(
            &pack.game_data,
            pack.item_names
                .iter()
                .map(|names| (&names.characters, &names.weapons)),
        )
    }

    pub fn from_data<'a>(
        game_data: &teyvatme_game_data::AnimeGameData,
        names: impl IntoIterator<Item = (&'a HashMap<u32, String>, &'a HashMap<u32, String>)>,
    ) -> Self {
        let names: Vec<_> = names.into_iter().collect();
        fn pairs(names: &HashMap<u32, String>) -> impl Iterator<Item = (u32, &str)> {
            names.iter().map(|(id, name)| (*id, name.as_str()))
        }
        Self::new(
            game_data
                .characters()
                .chain(names.iter().flat_map(|(items, _)| pairs(items))),
            game_data
                .weapons()
                .chain(names.iter().flat_map(|(_, items)| pairs(items))),
        )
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
    items: Option<Arc<ItemIds>>,
    on: bool,
    /// A read is running on its thread.
    busy: Arc<AtomicBool>,
    cancelled: Arc<AtomicBool>,
    /// The next read goes through every page, not only to the records stored.
    all: bool,
    /// The key of a link pasted in, kept apart from the game's: a game login
    /// neither drops it nor stops its read, and its account comes from its
    /// own records.
    link: Arc<Mutex<Option<WishKey>>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    uid: u32,
    /// The banners being read, in order, with the new records found so far,
    /// the pages read and whether each is done; Miliastra Wonderland's two
    /// kinds (1000, 2000) last.
    banners: Vec<BannerProgress>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BannerProgress {
    banner: Banner,
    added: usize,
    page: u32,
    done: bool,
}

/// What asking for a read again came to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Refresh {
    /// Every banner is read now, or once the last read is a minute old.
    Reading,
    /// No key from the game's history this login nor a link, or it expired.
    NoKey,
    /// Reading the wish history is turned off, and no link was given.
    Off,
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
    pub fn new(on: bool) -> Self {
        let (hub, receivers) = WishHub::new(Arc::new(|| {}));
        Self {
            hub,
            receivers,
            schedule: Schedule::default(),
            items: None,
            on,
            busy: Arc::default(),
            cancelled: Arc::default(),
            all: false,
            link: Arc::default(),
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

    /// Reads every banner, on the user's asking, with the key the game's
    /// history handed over this login or a link gave; `all` goes through
    /// every page, filling in records missing between those stored.
    pub fn refresh(&mut self, all: bool) -> Refresh {
        let now = Instant::now();
        if self.fresh_key(now).is_none() {
            return if self.on {
                Refresh::NoKey
            } else {
                Refresh::Off
            };
        }
        self.all |= all;
        self.schedule.on_new_key(now);
        Refresh::Reading
    }

    /// Takes the key of a wish history link from elsewhere (another tool, a
    /// browser) and reads with it; false when `url` has no key or no server
    /// it names. Its account is learned from the records it reads.
    pub fn read_link(&mut self, url: &str) -> bool {
        let Some(key) = key_of_link(url, Instant::now()) else {
            return false;
        };
        *lock(&self.link) = Some(key);
        self.refresh(false);
        true
    }

    /// The wish history link of the key held, as other tools take it.
    pub fn link(&self) -> Option<String> {
        self.fresh_key(Instant::now())
            .map(|(key, _)| key.wish_url())
    }

    /// The newer of the game's key and a pasted link's, and whether it is the
    /// link's.
    fn fresh_key(&self, now: Instant) -> Option<(WishKey, bool)> {
        let game = self.receivers.key_rx.borrow().clone();
        let link = lock(&self.link).clone();
        let game = game.filter(|key| key.is_fresh(now));
        let link = link.filter(|key| key.is_fresh(now));
        match (game, link) {
            (Some(game), Some(link)) if link.remaining(now) > game.remaining(now) => {
                Some((link, true))
            }
            (Some(game), _) => Some((game, false)),
            (None, link) => link.map(|key| (key, true)),
        }
    }

    /// A new login, or sync stopped: the key goes, and a read under way stops.
    pub fn made(&self, host: &Host, wishes: &[LiveWish], uid: Option<u32>) {
        let Some(uid) = uid.map(u64::from) else {
            return;
        };
        let mut db = host.db();
        let mut stored = false;
        for wish in wishes {
            match db.add_live_wish(uid, wish) {
                Ok(()) => stored = true,
                Err(error) => tracing::warn!(%error, "saving a live wish failed"),
            }
        }
        drop(db);
        if stored {
            host.emit("wishes-live", uid);
        }
    }

    pub fn cancel(&mut self) {
        self.cancelled.store(true, Ordering::Release);
        self.schedule.clear();
        self.all = false;
    }

    pub fn new_login(&self) {
        self.hub.new_login();
    }

    /// Called on the supervisor thread: don't delete while a worker may write
    /// another banner, or a read requested earlier is still waiting to start.
    pub fn has_pending_read(&self) -> bool {
        self.busy.load(Ordering::Acquire) || self.schedule.next_due().is_some()
    }

    /// Takes the hub's triggers and starts a read when one is due.
    pub fn tick(&mut self, host: &Arc<Host>) {
        let now = Instant::now();
        while let Ok(trigger) = self.receivers.trigger_rx.try_recv() {
            match trigger {
                // Reads start only when the user asks (`refresh`), as the user
                // chose: opening the history in the game just hands over the key.
                Trigger::NewKey | Trigger::Wish(_) => {}
                Trigger::Cleared => {
                    self.schedule.clear();
                    self.all = false;
                }
            }
        }
        if self.busy.load(Ordering::Acquire)
            || !self.schedule.next_due().is_some_and(|due| due <= now)
        {
            return;
        }
        let banners = self.schedule.take_due(now);
        let all = std::mem::take(&mut self.all);
        let Some((key, from_link)) = self.fresh_key(now) else {
            return;
        };
        let uid = key.uid();
        self.busy.store(true, Ordering::Release);
        let busy = self.busy.clone();
        self.cancelled.store(false, Ordering::Release);
        let cancelled = self.cancelled.clone();
        let host = host.clone();
        let items = self.items.clone();
        let login = self.receivers.login_rx.clone();
        let key_tx = self.hub.key_sender();
        let link = self.link.clone();
        let spawned = std::thread::Builder::new()
            .name("moongazer-wishes".to_owned())
            .spawn(move || {
                let started = *login.borrow();
                let stopped = || {
                    cancelled.load(Ordering::Acquire) || (!from_link && *login.borrow() != started)
                };
                let end = match tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                {
                    Ok(runtime) => runtime.block_on(read(
                        &host,
                        items.as_deref(),
                        key.clone(),
                        uid,
                        &banners,
                        all,
                        stopped,
                    )),
                    Err(_) => ReadEnd {
                        uid: uid.unwrap_or(0),
                        added: Vec::new(),
                        error: Some("failed"),
                    },
                };
                // Only the key read with: another may have come meanwhile.
                let mut link = lock(&link);
                let ours = link.as_ref().is_some_and(|held| held.same_key(&key));
                if end.error == Some("expired") {
                    if ours {
                        *link = None;
                    }
                    key_tx.send_if_modified(|game| {
                        let expired = game.as_ref().is_some_and(|game| game.same_key(&key));
                        if expired {
                            *game = None;
                        }
                        expired
                    });
                } else if ours
                    && end.uid != 0
                    && let Some(held) = link.as_mut()
                    && held.uid().is_none()
                {
                    *held = held.clone().with_uid(Some(end.uid));
                }
                drop(link);
                if end.error.is_none() && end.uid != 0 {
                    let at = super::now_ms().to_string();
                    let key = format!("wishes.readAt:{}", end.uid);
                    let _ = host.db().set_setting(&key, &at);
                }
                host.emit(READ_EVENT, end);
                busy.store(false, Ordering::Release);
            });
        if spawned.is_err() {
            self.busy.store(false, Ordering::Release);
        }
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// Reads `banners` of `uid` (learned from the first records when not known),
/// then Miliastra Wonderland's, storing each banner's new records once it is
/// read to the first one already stored, or to its end with `all`.
async fn read(
    host: &Host,
    items: Option<&ItemIds>,
    key: WishKey,
    mut uid: Option<u32>,
    banners: &[Banner],
    all: bool,
    stopped: impl Fn() -> bool,
) -> ReadEnd {
    let mut progress = Progress {
        uid: uid.unwrap_or(0),
        banners: banners
            .iter()
            .chain(&ugc_wishes::KINDS)
            .map(|&banner| BannerProgress {
                banner,
                added: 0,
                page: 0,
                done: false,
            })
            .collect(),
    };
    let mut end = ReadEnd {
        uid: uid.unwrap_or(0),
        added: Vec::new(),
        error: None,
    };
    let Ok(http) = Http::new() else {
        end.error = Some("failed");
        return end;
    };
    let endpoint = key.endpoint().to_owned();
    let mut log = LogClient::new(http, endpoint, key.clone(), ThreadSleep, Pacing::default());
    host.emit(PROGRESS_EVENT, &progress);
    for (index, &banner) in banners.iter().enumerate() {
        log.next_banner();
        let read = read_banner(
            host,
            items,
            &mut log,
            &mut uid,
            banner,
            all,
            &stopped,
            |uid, page, added| {
                progress.uid = uid;
                progress.banners[index].page = page;
                progress.banners[index].added = added;
                host.emit(PROGRESS_EVENT, &progress);
            },
        )
        .await;
        if !banner_done(host, &mut progress, &mut end, index, uid, read) {
            return end;
        }
    }
    for (offset, &kind) in ugc_wishes::KINDS.iter().enumerate() {
        let index = banners.len() + offset;
        let read = ugc_wishes::read_kind(
            host,
            &key,
            kind,
            &mut uid,
            all,
            &stopped,
            |uid, page, added| {
                progress.uid = uid;
                progress.banners[index].page = page;
                progress.banners[index].added = added;
                host.emit(PROGRESS_EVENT, &progress);
            },
        )
        .await;
        if !banner_done(host, &mut progress, &mut end, index, uid, read) {
            return end;
        }
    }
    end
}

/// Records how reading a banner ended; false when the read stops there.
fn banner_done(
    host: &Host,
    progress: &mut Progress,
    end: &mut ReadEnd,
    index: usize,
    uid: Option<u32>,
    read: Result<usize, &'static str>,
) -> bool {
    let banner = progress.banners[index].banner;
    end.uid = uid.unwrap_or(0);
    progress.uid = end.uid;
    match read {
        Ok(added) => {
            tracing::info!(banner, added, "wish history: banner read");
            progress.banners[index].done = true;
            host.emit(PROGRESS_EVENT, &*progress);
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

async fn read_banner(
    host: &Host,
    items: Option<&ItemIds>,
    log: &mut LogClient<Http, ThreadSleep>,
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
        if let Some(ids) = items {
            ids.fill(&mut wishes);
        }
        let known = {
            let db = host.db();
            wishes
                .iter()
                .map(|wish| db.has_wish(u64::from(owner), wish.id))
                .collect::<anyhow::Result<Vec<bool>>>()
                .map_err(|_| "failed")?
        };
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
    host.db()
        .add_read_wishes(u64::from(owner), &new)
        .map_err(|_| "failed")
}

/// The key a wish history link carries, as it arrives at `now`: `authkey`,
/// the server from `game_biz`, a Chinese `region` or the host, and what of
/// the game's link it has. `None` without a key or a server.
fn key_of_link(url: &str, now: Instant) -> Option<WishKey> {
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
pub(super) struct Http(pub(super) reqwest::Client);

impl Http {
    pub(super) fn new() -> reqwest::Result<Self> {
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
        let mut reader = Reader::new(false);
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
