// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Whole reads of the wish history against a made-up API, without waiting.

use std::collections::VecDeque;

use serde_json::{Value, json};
use teyvatme_protocol::GachaAuthKey;

use super::super::wish_keys::tests::FakeStore;
use super::*;

const UID: u32 = 100_000_001;
const OTHER: u32 = 100_000_002;

enum Answer {
    /// A page of this many new records.
    Page(u64),
    Status(u16),
    Retcode(i32),
    Offline,
    /// Comes only after this long.
    Late(Duration),
    Never,
}
use Answer::{Late, Never, Offline, Page, Retcode, Status};

struct FakeHttp(Mutex<VecDeque<Answer>>);

impl HttpGet for FakeHttp {
    async fn get(&self, url: &reqwest::Url) -> Result<HttpReply, HttpError> {
        let query: HashMap<String, String> = url.query_pairs().into_owned().collect();
        let mut records = 0;
        let mut status = 200;
        let mut retcode = 0;
        let answer = lock(&self.0).pop_front();
        match answer {
            Some(Page(count)) => records = count,
            Some(Status(code)) => status = code,
            Some(Retcode(code)) => retcode = code,
            Some(Offline) => return Err(HttpError::Unreachable("no connection".to_owned())),
            Some(Late(by)) => tokio::time::sleep(by).await,
            Some(Never) => std::future::pending().await,
            None => {}
        }
        let kind: u64 = query["gacha_type"].parse().unwrap();
        let list: Vec<Value> = (1..=records)
            .map(|index| {
                json!({
                    "uid": UID.to_string(),
                    "gacha_type": kind.to_string(),
                    "op_gacha_type": kind.to_string(),
                    "schedule_id": "1",
                    "item_id": "1",
                    "time": "2026-01-02 03:04:05",
                    "name": "Test Blade",
                    "item_name": "Test Blade",
                    "item_type": "Weapon",
                    "rank_type": "3",
                    "id": (kind * 1000 - index).to_string(),
                })
            })
            .collect();
        let body = json!({ "retcode": retcode, "message": "", "data": { "list": list } });
        Ok(HttpReply {
            status,
            status_text: status.to_string(),
            body: body.to_string().into_bytes(),
        })
    }
}

/// Notes the waits and skips them, but stays in one of `stay`.
struct FakeSleep {
    waits: Mutex<Vec<u64>>,
    stay: Option<Duration>,
}

impl Sleeper for FakeSleep {
    async fn sleep(&self, duration: Duration) {
        lock(&self.waits).push(duration.as_secs());
        if self.stay == Some(duration) {
            std::future::pending::<()>().await;
        }
    }
}

/// What the page was told: the banner being read and what it waits for.
type Told = Vec<(Banner, Option<Wait>)>;

struct Outcome {
    end: ReadEnd,
    told: Told,
    waits: Vec<u64>,
    /// The records stored: the game's and Miliastra Wonderland's.
    stored: (usize, usize),
}

/// Reads the character event banner and both kinds of odes. `stay`: a wait
/// that never ends; `cancel_at`: cancels when the page is told of such a wait.
fn run(
    answers: impl IntoIterator<Item = Answer>,
    stay: Option<Duration>,
    cancel_at: Option<fn(Wait) -> bool>,
) -> Outcome {
    let dir = tempfile::tempdir().unwrap();
    let storage = Storage::open(dir.path().into());
    let key = WishKey::new("fake", "hk4e_cn", Instant::now()).with_uid(Some(UID));
    let told: Arc<Mutex<Told>> = Arc::default();
    let (cancel, cancelled) = oneshot::channel();
    let cancel = Mutex::new(Some(cancel));
    let sink = told.clone();
    let report = Report::new(UID, [301, 1000, 2000], move |progress| {
        let Some(at) = progress.banners.iter().find(|banner| !banner.done) else {
            return;
        };
        lock(&sink).push((at.banner, progress.wait));
        if let (Some(wait), Some(cancel_at)) = (progress.wait, cancel_at)
            && cancel_at(wait)
            && let Some(cancel) = lock(&cancel).take()
        {
            cancel.send(()).unwrap();
        }
    });
    let net = Watched {
        http: FakeHttp(Mutex::new(answers.into_iter().collect())),
        sleeper: FakeSleep {
            waits: Mutex::default(),
            stay,
        },
        report,
        slow: Duration::from_millis(50),
    };
    let reading = read(&storage, &net, &key, &[301], false, || false, async {
        // A read never cancelled keeps its sender, inside the report.
        cancelled.await.unwrap();
    });
    let end = tauri::async_runtime::block_on(reading);
    let stored = storage
        .with_db(|db| {
            let uid = u64::from(UID);
            Ok((db.wishes(uid)?.len(), db.ugc_wishes(uid)?.len()))
        })
        .unwrap();
    let told = std::mem::take(&mut *lock(&told));
    let waits = std::mem::take(&mut *lock(&net.sleeper.waits));
    Outcome {
        end,
        told,
        waits,
        stored,
    }
}

/// The retries the page was told of, by banner, each followed by "reading".
fn retries(told: &Told) -> Vec<(Banner, usize, usize)> {
    told.windows(2)
        .filter_map(|pair| match pair[0] {
            (banner, Some(Wait::Retry { retry, of, .. })) => {
                assert!(pair[1] == (banner, None), "a retry under way is reading");
                Some((banner, retry, of))
            }
            _ => None,
        })
        .collect()
}

#[test]
fn an_ordinary_read_tells_of_no_wait() {
    let outcome = run([Page(3), Page(2), Page(0)], None, None);
    assert_eq!(outcome.end.error, None);
    assert_eq!(outcome.end.added, [(301, 3), (1000, 2), (2000, 0)]);
    assert_eq!(outcome.stored, (3, 2));
    assert!(outcome.told.iter().all(|(_, wait)| wait.is_none()));
}

#[test]
fn waits_between_pages_and_banners_are_no_retries() {
    let pacing = Pacing::default();
    assert!(!BACKOFF.contains(&pacing.request) && !BACKOFF.contains(&pacing.banner));
}

#[test]
fn each_retry_is_told_and_then_the_read_goes_on() {
    let outcome = run(
        [
            Offline,
            Status(429),
            Page(1),
            Retcode(-110),
            Status(503),
            Offline,
            Page(1),
        ],
        None,
        None,
    );
    assert_eq!(outcome.end.error, None);
    assert_eq!(outcome.stored, (1, 1));
    assert_eq!(
        retries(&outcome.told),
        [
            (301, 1, 3),
            (301, 2, 3),
            (1000, 1, 3),
            (1000, 2, 3),
            (1000, 3, 3)
        ]
    );
}

#[test]
fn a_slow_request_is_told_until_it_is_answered() {
    let late = || Late(Duration::from_millis(200));
    let outcome = run([late(), late()], None, None);
    assert_eq!(outcome.end.error, None);
    let slow: Vec<Banner> = outcome
        .told
        .windows(2)
        .filter(|pair| pair[0].1 == Some(Wait::Slow) && pair[1].1.is_none())
        .map(|pair| pair[0].0)
        .collect();
    assert_eq!(slow, [301, 1000]);
}

#[test]
fn a_read_fails_once_its_retries_are_used_up() {
    for (answer, error) in [
        (Status(503), "failed"),
        (Offline, "failed"),
        (Status(429), "busy"),
        (Retcode(-110), "busy"),
    ] {
        let same = || match &answer {
            Status(code) => Status(*code),
            Retcode(code) => Retcode(*code),
            _ => Offline,
        };
        let game = run((0..4).map(|_| same()), None, None);
        assert_eq!(game.end.error, Some(error));
        assert_eq!(game.waits, [5, 15, 45]);
        let odes = run(
            std::iter::once(Page(2)).chain((0..4).map(|_| same())),
            None,
            None,
        );
        assert_eq!(odes.end.error, Some(error));
        assert_eq!(odes.end.added, [(301, 2)]);
        assert_eq!(odes.waits, [0, 5, 15, 45]);
    }
}

#[test]
fn cancelling_drops_the_wait_before_a_retry_and_keeps_the_banners_read() {
    let retrying: fn(Wait) -> bool = |wait| matches!(wait, Wait::Retry { retry: 2, .. });
    let game = run([Offline, Offline], Some(BACKOFF[1]), Some(retrying));
    assert_eq!(game.end.error, Some("stopped"));
    assert_eq!(game.stored, (0, 0));
    let odes = run(
        [Page(2), Offline, Offline],
        Some(BACKOFF[1]),
        Some(retrying),
    );
    assert_eq!(odes.end.error, Some("stopped"));
    assert_eq!(odes.end.added, [(301, 2)]);
    assert_eq!(odes.stored, (2, 0));
}

#[test]
fn cancelling_drops_the_request_under_way() {
    let slow: fn(Wait) -> bool = |wait| wait == Wait::Slow;
    let game = run([Never], None, Some(slow));
    assert_eq!(game.end.error, Some("stopped"));
    let odes = run([Page(2), Never], None, Some(slow));
    assert_eq!(odes.end.error, Some("stopped"));
    assert_eq!(odes.stored, (2, 0));
}

fn reader(on: bool) -> (Reader, FakeStore) {
    let store = FakeStore::default();
    (Reader::new(on, Box::new(store.clone())), store)
}

fn hold(reader: &Reader, name: &str, uid: Option<u32>) {
    let key = WishKey::new(name, "hk4e_cn", Instant::now()).with_uid(uid);
    lock(&reader.keys).receive(key, true, now_ms());
}

/// The game hands over a key while `uid` is logged in.
fn game_key(reader: &mut Reader, name: &str, uid: Option<u32>) {
    let key = GachaAuthKey::new(name, "webview_gacha", "hk4e_cn");
    reader.forward(vec![WishEvent::Key(key)], uid);
}

/// Whether the link the account would copy is of the key `name`.
fn links(reader: &Reader, uid: u32, name: &str) -> bool {
    let key = concat!("auth", "key=");
    reader
        .link(uid.into())
        .is_some_and(|link| link.contains(&format!("{key}{name}&")))
}

/// A reader with a key whose last read started `ago`, asked to read again.
fn asked_again(ago: Duration) -> (Reader, Instant) {
    let (mut reader, _) = reader(false);
    let now = Instant::now();
    hold(&reader, "fake", Some(UID));
    let last = now.checked_sub(ago).unwrap();
    reader.schedule.on_new_key(last);
    reader.schedule.take_due(last);
    assert_eq!(reader.refresh(UID.into(), true), Refresh::Reading);
    (reader, now)
}

/// The error a read held back ended with.
fn ended(news: Option<HeldBack>) -> Option<&'static str> {
    match news {
        Some(HeldBack::Ended(end)) => {
            assert_eq!((end.uid, end.added.len()), (UID, 0));
            end.error
        }
        _ => None,
    }
}

#[test]
fn a_read_within_the_minute_is_told_once_and_then_starts() {
    let (mut reader, now) = asked_again(Duration::from_secs(20));
    let Some(HeldBack::Waiting(progress)) = reader.held_back(now) else {
        panic!("the wait was not told");
    };
    let Some(Wait::Start { until }) = progress.wait else {
        panic!("not a wait to start");
    };
    assert!((38_000..=40_100).contains(&(until - now_ms())));
    assert_eq!(progress.banners.len(), BANNERS.len() + 2);
    assert!(reader.has_pending_read());

    // Asking again neither tells it twice nor moves it.
    let due = reader.schedule.next_due();
    assert_eq!(reader.refresh(UID.into(), false), Refresh::Reading);
    assert_eq!(reader.schedule.next_due(), due);
    assert!(reader.held_back(now).is_none());
    // Due: nothing more to tell, and it can start.
    let later = now + Duration::from_secs(41);
    assert!(reader.held_back(later).is_none());
    assert_eq!(reader.schedule.take_due(later), BANNERS);
}

#[test]
fn a_wait_of_under_a_second_or_none_is_not_told() {
    for ago in [59_500, 61_000] {
        let (mut reader, now) = asked_again(Duration::from_millis(ago));
        assert!(reader.held_back(now).is_none());
        reader.cancel();
        assert!(reader.held_back(now).is_none());
    }
}

#[test]
fn a_read_held_back_that_goes_is_told_to_end() {
    let started = || {
        let (mut reader, now) = asked_again(Duration::from_secs(20));
        assert!(reader.held_back(now).is_some());
        (reader, now)
    };
    // Cancelled; the next read then starts at once.
    let (mut reader, now) = started();
    reader.cancel();
    assert_eq!(ended(reader.held_back(now)), Some("stopped"));
    assert!(reader.held_back(now).is_none());
    assert!(!reader.has_pending_read());
    reader.refresh(UID.into(), false);
    assert_eq!(reader.schedule.take_due(Instant::now()), BANNERS);
    // A new login, or sync stopped.
    let (mut reader, now) = started();
    reader.new_login();
    reader.take_triggers();
    assert_eq!(ended(reader.held_back(now)), Some("stopped"));
    // The key expired.
    let (mut reader, now) = started();
    lock(&reader.keys).clear();
    assert_eq!(ended(reader.held_back(now)), Some("expired"));
    assert!(!reader.has_pending_read());
}

#[test]
fn after_cancelling_the_next_read_starts_at_once() {
    let (mut reader, _) = reader(false);
    hold(&reader, "fake", Some(UID));
    assert_eq!(reader.refresh(UID.into(), true), Refresh::Reading);
    assert!(!reader.schedule.take_due(Instant::now()).is_empty());
    reader.busy.store(true, Ordering::Release);
    let (cancel, mut cancelled) = oneshot::channel();
    reader.cancel = Some(cancel);

    reader.cancel();
    assert!(cancelled.try_recv().is_ok());
    assert!(!reader.all);
    // The archive stays locked until the thread has ended.
    assert!(reader.has_pending_read());
    reader.busy.store(false, Ordering::Release);
    assert!(!reader.has_pending_read());

    assert_eq!(reader.refresh(UID.into(), false), Refresh::Reading);
    assert!(!reader.schedule.take_due(Instant::now()).is_empty());
}

#[test]
fn the_games_key_outlives_the_login_and_the_app() {
    let (mut reader, store) = reader(true);
    game_key(&mut reader, "first", Some(UID));
    reader.new_login();
    reader.take_triggers();
    assert!(links(&reader, UID, "first"));
    assert_eq!(reader.refresh(UID.into(), false), Refresh::Reading);
    // The account logged in now has a key of its own.
    game_key(&mut reader, "second", Some(OTHER));
    reader.new_login();
    for mut reader in [reader, Reader::new(true, Box::new(store))] {
        assert!(links(&reader, UID, "first"));
        assert!(links(&reader, OTHER, "second"));
        game_key(&mut reader, "newer", Some(UID));
        assert!(links(&reader, UID, "newer"));
        assert!(links(&reader, OTHER, "second"));
    }
}

#[test]
fn an_account_without_a_key_does_not_get_anothers() {
    let (mut reader, _) = reader(true);
    game_key(&mut reader, "fake", Some(UID));
    assert_eq!(reader.refresh(OTHER.into(), false), Refresh::NoKey);
    assert!(reader.link(OTHER.into()).is_none());
    assert!(!reader.has_pending_read());
}

#[test]
fn a_game_key_is_the_accounts_once_the_login_is_known() {
    let (mut reader, store) = reader(true);
    game_key(&mut reader, "fake", None);
    assert!(reader.link(UID.into()).is_none() && store.uids().is_empty());
    // Until then an update reads with it, to learn the account.
    assert_eq!(reader.refresh(UID.into(), false), Refresh::Reading);
    assert_eq!(reader.account, None);
    reader.forward(vec![WishEvent::Banners(Vec::new())], Some(UID));
    assert!(links(&reader, UID, "fake"));
    assert_eq!(store.uids(), [u64::from(UID)]);
}

#[test]
fn asking_for_another_account_replaces_the_read_held_back() {
    let (mut reader, now) = asked_again(Duration::from_secs(20));
    hold(&reader, "other", Some(OTHER));
    assert!(reader.held_back(now).is_some());
    assert_eq!(reader.refresh(OTHER.into(), false), Refresh::Reading);
    assert!(!reader.all);
    let Some(HeldBack::Waiting(progress)) = reader.held_back(now) else {
        panic!("the other account's wait was not told");
    };
    assert_eq!(progress.uid, OTHER);
}

#[test]
fn turning_reading_off_drops_every_key() {
    let (mut reader, store) = reader(true);
    game_key(&mut reader, "fake", Some(UID));
    hold(&reader, "other", Some(OTHER));
    hold(&reader, "pasted", None);
    reader.set_on(false);
    assert!(store.uids().is_empty());
    for uid in [UID, OTHER] {
        assert_eq!(reader.refresh(uid.into(), false), Refresh::Off);
        assert!(reader.link(uid.into()).is_none());
    }
}

#[test]
fn deleting_an_account_drops_its_key_and_its_read() {
    let (mut reader, now) = asked_again(Duration::from_secs(20));
    hold(&reader, "other", Some(OTHER));
    assert!(reader.held_back(now).is_some());
    reader.forget(UID.into());
    assert_eq!(ended(reader.held_back(now)), Some("stopped"));
    assert!(reader.link(UID.into()).is_none());
    assert!(links(&reader, OTHER, "other"));
}

#[test]
fn opening_the_history_reads_by_itself_only_while_a_wish_waits_for_its_record() {
    let dir = tempfile::tempdir().unwrap();
    let storage = Storage::open(dir.path().into());
    let wish = |uid: u32| {
        let wish = LiveWish {
            time: 1,
            gacha_type: 301,
            items: vec![11_301],
            radiance: false,
        };
        storage
            .with_db(|db| db.add_live_wish(u64::from(uid), &wish))
            .unwrap();
    };
    let (mut reader, _) = reader(true);
    game_key(&mut reader, "fake", Some(UID));
    let now = Instant::now();
    reader.ask_unasked(&storage, now);
    assert!(!reader.has_pending_read(), "no wish waits");

    wish(OTHER);
    game_key(&mut reader, "again", Some(UID));
    reader.ask_unasked(&storage, Instant::now());
    assert!(!reader.has_pending_read(), "another account's wish waits");

    wish(UID);
    game_key(&mut reader, "once more", Some(UID));
    reader.ask_unasked(&storage, Instant::now());
    assert!(reader.has_pending_read() && reader.unasked);
    assert_eq!(reader.account, Some(UID.into()));

    // Asking for it makes it the user's own.
    assert_eq!(reader.refresh(UID.into(), true), Refresh::Reading);
    assert!(!reader.unasked);
}

#[test]
fn a_read_not_asked_for_is_held_back_without_a_word() {
    let (mut reader, now) = asked_again(Duration::from_secs(20));
    reader.unasked = true;
    assert!(reader.held_back(now).is_none());
    reader.cancel();
    assert!(reader.held_back(now).is_none());
}
