// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Reading Miliastra Wonderland's wish history (its "odes"), after the
//! game's banners and with the same key: the one either history page hands
//! over works for both APIs; the Wonderland's own login key does not.
//! Its API pages by five records whatever size is asked, and leaves
//! `item_type` and `rank_type` empty.

use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;
use storage::UgcWish;
use tauri::{AppHandle, Manager};
use teyvatme_core::wish::link::{CN_LOG_URL, WishKey};

use super::wishes::{Http, MAX_PAGES};
use crate::snapshots::Storage;
use crate::wishes::{timezone, ugc_record};

/// The two kinds asked for: the standard ode, and every event ode.
pub const KINDS: [u32; 2] = [1000, 2000];

const CN_URL: &str = "https://public-operation-hk4e.mihoyo.com/gacha_info/api/getBeyondGachaLog";
const GLOBAL_URL: &str =
    "https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/api/getBeyondGachaLog";
const PAGE_SIZE: usize = 5;
/// Between two pages: five records a page make many more pages than the
/// game's banners, so less than their second.
const PACE: Duration = Duration::from_millis(300);
const BACKOFF: [Duration; 3] = [
    Duration::from_secs(5),
    Duration::from_secs(15),
    Duration::from_secs(45),
];
/// The API's "key expired" and "visit too frequently".
const RETCODE_EXPIRED: i64 = -101;
const RETCODE_TOO_FREQUENT: i64 = -110;

#[derive(Deserialize)]
struct Answer {
    retcode: i64,
    data: Option<Data>,
}

#[derive(Deserialize)]
struct Data {
    list: Vec<Value>,
}

/// Reads `kind` back to the first record already stored, or to its end
/// with `all`, and stores what is new; `on_page` hears the account, the
/// page just read and the new records so far.
pub(super) async fn read_kind(
    app: &AppHandle,
    key: &WishKey,
    kind: u32,
    uid: &mut Option<u32>,
    all: bool,
    stopped: impl Fn() -> bool,
    mut on_page: impl FnMut(u32, u32, usize),
) -> Result<usize, &'static str> {
    let storage = app.state::<Storage>();
    let http = Http::new().map_err(|_| "failed")?;
    let endpoint = if key.endpoint() == CN_LOG_URL {
        CN_URL
    } else {
        GLOBAL_URL
    };
    let kind_text = kind.to_string();
    let size = PAGE_SIZE.to_string();
    let mut new = Vec::new();
    let mut end_id = 0;
    for page in 1..=MAX_PAGES {
        if stopped() {
            return Err("stopped");
        }
        // The read has a thread of its own, so its waits just sleep.
        std::thread::sleep(PACE);
        let page_text = page.to_string();
        let end_text = end_id.to_string();
        let url = key.url_at(
            endpoint,
            &[
                ("gacha_type", &kind_text),
                ("size", &size),
                ("page", &page_text),
                ("end_id", &end_text),
            ],
        );
        let list = fetch(&http, &url).await?;
        if uid.is_none()
            && let Some(first) = list.first().and_then(|record| record.get("uid"))
        {
            *uid = Some(text(first).and_then(|t| t.parse().ok()).ok_or("failed")?);
        }
        let Some(owner) = *uid else {
            break;
        };
        let owner_text = owner.to_string();
        if list
            .iter()
            .any(|record| record.get("uid").and_then(text).as_deref() != Some(&owner_text))
        {
            return Err("otherAccount");
        }
        let zone = timezone(u64::from(owner));
        let wishes: Vec<UgcWish> = list
            .iter()
            .map(|record| ugc_record(record, zone))
            .collect::<Option<_>>()
            .ok_or("failed")?;
        let known = storage
            .with_db(|db| {
                wishes
                    .iter()
                    .map(|wish| db.has_ugc_wish(u64::from(owner), wish.id))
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
        if (met && !all) || list.len() < PAGE_SIZE {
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
        .with_db(|db| db.add_ugc_wishes(u64::from(owner), &new))
        .map_err(|_| "failed")
}

/// One page's records, retrying a throttle or a failed request after a
/// back-off.
async fn fetch(http: &Http, url: &reqwest::Url) -> Result<Vec<Value>, &'static str> {
    let mut backoff = BACKOFF.into_iter();
    loop {
        let retry = match http.0.get(url.clone()).send().await {
            Ok(response) if response.status().as_u16() == 429 => "busy",
            Ok(response) if response.status().is_server_error() => "failed",
            Ok(response) if !response.status().is_success() => return Err("failed"),
            Ok(response) => {
                let answer: Answer = response.json().await.map_err(|_| "failed")?;
                match answer.retcode {
                    0 => return answer.data.map(|data| data.list).ok_or("failed"),
                    RETCODE_EXPIRED => return Err("expired"),
                    RETCODE_TOO_FREQUENT => "busy",
                    retcode => {
                        tracing::info!(retcode, "Miliastra wish history refused");
                        return Err("failed");
                    }
                }
            }
            // Without the URL: it carries the key.
            Err(err) => {
                tracing::info!(
                    "Miliastra wish history request failed: {}",
                    err.without_url()
                );
                "failed"
            }
        };
        let Some(wait) = backoff.next() else {
            return Err(retry);
        };
        std::thread::sleep(wait);
    }
}

fn text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}
