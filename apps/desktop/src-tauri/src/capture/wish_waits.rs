// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! How a read of the wish history goes, told to the page as it changes:
//! the banners' progress, and what it waits for when the game's API is slow
//! or a request is to be sent again. The API client does not tell when it
//! retries, so that is learned from the requests and waits it asks for.

use std::pin::pin;
use std::sync::Mutex;
use std::task::Poll;
use std::time::Duration;

use serde::Serialize;
use teyvatme_core::wish::Banner;
use teyvatme_core::wish::api::{HttpError, HttpGet, HttpReply, Sleeper};

use super::wishes::lock;
use crate::wishes::now_ms;

/// Before each retry of a failed or throttled request. None of them is as
/// short as a wait between pages or banners: that is how a retry is told.
pub(super) const BACKOFF: [Duration; 3] = [
    Duration::from_secs(5),
    Duration::from_secs(15),
    Duration::from_secs(45),
];
/// A request without an answer for this long is called slow.
pub(super) const SLOW: Duration = Duration::from_secs(5);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Progress {
    pub uid: u32,
    /// The banners being read, in order, with the new records found so far,
    /// the pages read and whether each is done; Miliastra Wonderland's two
    /// kinds (1000, 2000) last.
    pub banners: Vec<BannerProgress>,
    /// What holds up the first banner not done; `None` while it goes as usual.
    pub wait: Option<Wait>,
}

impl Progress {
    /// Nothing read yet.
    pub fn new(uid: u32, banners: impl IntoIterator<Item = Banner>, wait: Option<Wait>) -> Self {
        let banners = banners
            .into_iter()
            .map(|banner| BannerProgress {
                banner,
                added: 0,
                page: 0,
                done: false,
            })
            .collect();
        Self { uid, banners, wait }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct BannerProgress {
    pub banner: Banner,
    pub added: usize,
    pub page: u32,
    pub done: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(super) enum Wait {
    /// The read starts at `until`, in milliseconds since 1970: the last one
    /// was less than a minute before.
    Start { until: i64 },
    /// The request under way has had no answer for a while.
    Slow,
    /// The last request failed; retry number `retry` of `of` is sent at
    /// `until`, as above.
    Retry { retry: usize, of: usize, until: i64 },
}

/// The progress of one read; `emit` hears every change.
pub(super) struct Report {
    progress: Mutex<Progress>,
    emit: Box<dyn Fn(&Progress) + Send + Sync>,
}

impl Report {
    pub fn new(
        uid: u32,
        banners: impl IntoIterator<Item = Banner>,
        emit: impl Fn(&Progress) + Send + Sync + 'static,
    ) -> Self {
        Self {
            progress: Mutex::new(Progress::new(uid, banners, None)),
            emit: Box::new(emit),
        }
    }

    /// The read got further, so it waits for nothing.
    pub fn update(&self, change: impl FnOnce(&mut Progress)) {
        let mut progress = lock(&self.progress);
        change(&mut progress);
        progress.wait = None;
        (self.emit)(&progress);
    }

    fn wait(&self, wait: Option<Wait>) {
        let mut progress = lock(&self.progress);
        if progress.wait != wait {
            progress.wait = wait;
            (self.emit)(&progress);
        }
    }

    fn reading(&self) -> Option<Banner> {
        let progress = lock(&self.progress);
        let at = progress.banners.iter().find(|banner| !banner.done)?;
        Some(at.banner)
    }
}

/// The HTTP client and the waits of a read, reporting slow requests and
/// retries.
pub(super) struct Watched<H, S> {
    pub http: H,
    pub sleeper: S,
    pub report: Report,
    pub slow: Duration,
}

impl<H: HttpGet + Sync, S: Sync> HttpGet for &Watched<H, S> {
    async fn get(&self, url: &reqwest::Url) -> Result<HttpReply, HttpError> {
        self.report.wait(None);
        let mut request = pin!(self.http.get(url));
        match tokio::time::timeout(self.slow, request.as_mut()).await {
            Ok(answer) => answer,
            Err(_) => {
                self.report.wait(Some(Wait::Slow));
                request.await
            }
        }
    }
}

impl<H: Sync, S: Sleeper + Sync> Sleeper for &Watched<H, S> {
    async fn sleep(&self, duration: Duration) {
        if let Some(index) = BACKOFF.iter().position(|&backoff| backoff == duration) {
            let retry = index + 1;
            tracing::info!(
                banner = self.report.reading(),
                retry,
                seconds = duration.as_secs(),
                "wish history: waiting to retry"
            );
            self.report.wait(Some(Wait::Retry {
                retry,
                of: BACKOFF.len(),
                until: now_ms() + duration.as_millis() as i64,
            }));
        }
        self.sleeper.sleep(duration).await;
    }
}

/// Runs `read` to its end, or drops it where it waits once `cancelled` is
/// ready: `None` then.
pub(super) async fn until_cancelled<T>(
    read: impl Future<Output = T>,
    cancelled: impl Future,
) -> Option<T> {
    let mut read = pin!(read);
    let mut cancelled = pin!(cancelled);
    std::future::poll_fn(|cx| {
        if cancelled.as_mut().poll(cx).is_ready() {
            return Poll::Ready(None);
        }
        read.as_mut().poll(cx).map(Some)
    })
    .await
}
