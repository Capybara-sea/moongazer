// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! A background manifest covers both public indexes. A visible page reads its local
//! data before it requests a missing or changed index. No player selections are sent.

mod manifest;
pub use manifest::start;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Write;
use std::num::NonZeroU32;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, ensure};
use reqwest::header::{ETAG, IF_NONE_MATCH};
use reqwest::{Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

/// Shared by discovery and all public indexes, including builds made outside CI.
pub(crate) const API_ROOT: &str = "https://api.moongazer.group/global/v1/";

const DAY: u64 = 86_400;
const MAX_BYTES: usize = 1 << 20;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Dataset {
    Spincrystals,
    Characters,
}

impl Dataset {
    fn suffix(self) -> &'static str {
        match self {
            Self::Spincrystals => "maps/spincrystals",
            Self::Characters => "guides/characters",
        }
    }

    fn file(self) -> &'static str {
        match self {
            Self::Spincrystals => "spincrystals.json",
            Self::Characters => "characters.json",
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Guide {
    // Match the API's sorted JSON keys, including a missing site's explicit null.
    hoyolab_id: Option<String>,
    miyoushe_id: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(untagged)]
pub enum Index {
    Map {
        version: Option<String>,
        updated_at: String,
        markers: BTreeMap<String, Vec<NonZeroU32>>,
    },
    Characters {
        version: Option<String>,
        updated_at: String,
        guides: BTreeMap<String, Guide>,
    },
}

fn valid_id(value: &str) -> bool {
    value
        .parse::<NonZeroU32>()
        .is_ok_and(|id| id.to_string() == value)
}

fn valid_topic(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

impl Index {
    fn version(&self) -> Option<&str> {
        match self {
            Self::Map { version, .. } | Self::Characters { version, .. } => version.as_deref(),
        }
    }

    fn updated_at(&self) -> Option<chrono::DateTime<chrono::FixedOffset>> {
        let (Self::Map { updated_at, .. } | Self::Characters { updated_at, .. }) = self;
        chrono::DateTime::parse_from_rfc3339(updated_at).ok()
    }

    fn valid(&self, kind: Dataset) -> bool {
        if self.updated_at().is_none() {
            return false;
        }
        match (kind, self) {
            (Dataset::Spincrystals, Self::Map { markers, .. }) => {
                let mut all = HashSet::new();
                !markers.is_empty()
                    && markers.iter().all(|(key, ids)| {
                        valid_id(key)
                            && !ids.is_empty()
                            && ids.is_sorted()
                            && ids.iter().all(|id| all.insert(*id))
                    })
                    && matches_version(self.version(), markers)
            }
            (Dataset::Characters, Self::Characters { guides, .. }) => {
                !guides.is_empty()
                    && guides.iter().all(|(key, g)| {
                        valid_id(key)
                            && (g.miyoushe_id.is_some() || g.hoyolab_id.is_some())
                            && g.miyoushe_id.as_deref().is_none_or(valid_topic)
                            && g.hoyolab_id.as_deref().is_none_or(valid_topic)
                    })
                    && matches_version(self.version(), guides)
            }
            _ => false,
        }
    }
}

// Index keys and guide IDs are ASCII. BTreeMap order and compact JSON therefore
// match the server's canonical representation. Legacy indexes have no digest.
fn matches_version(version: Option<&str>, content: &impl Serialize) -> bool {
    version.is_none_or(|expected| {
        valid_version(expected)
            && serde_json::to_vec(content).is_ok_and(|bytes| {
                Sha256::digest(bytes).iter().enumerate().all(|(i, &byte)| {
                    u8::from_str_radix(&expected[2 * i..2 * i + 2], 16) == Ok(byte)
                })
            })
    })
}

fn valid_version(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

#[derive(Deserialize)]
struct Envelope<T = Index> {
    retcode: i32,
    data: T,
}

#[derive(Clone, Deserialize, Serialize)]
struct Cached {
    root: Option<String>,
    checked_at: u64,
    etag: Option<String>,
    data: Index,
}

impl Cached {
    fn applies_to(&self, root: &Url) -> bool {
        // Old builds wrote unscoped indexes. Never send another route's validator.
        self.root
            .as_deref()
            .is_none_or(|stored| stored == root.as_str())
    }
}

fn read(path: &Path, kind: Dataset) -> Option<Cached> {
    if fs::metadata(path).ok()?.len() > (MAX_BYTES * 2) as u64 {
        return None;
    }
    let cached: Cached = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    cached.data.valid(kind).then_some(cached)
}

fn store(path: &Path, cached: &impl Serialize) -> Result<()> {
    let dir = path.parent().context("missing cache directory")?;
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    file.write_all(&serde_json::to_vec(cached)?)?;
    file.persist(path)?;
    Ok(())
}

/// None means the server validated the exact representation we already hold.
async fn request<T: serde::de::DeserializeOwned>(
    client: &Client,
    url: Url,
    etag: Option<&str>,
) -> Result<Option<(T, Option<String>)>> {
    let mut request = client.get(url);
    if let Some(value) = etag {
        request = request.header(IF_NONE_MATCH, value);
    }
    let mut response = request.send().await?;
    if response.status() == StatusCode::NOT_MODIFIED && etag.is_some() {
        return Ok(None);
    }
    ensure!(response.status() == StatusCode::OK, "index unavailable");
    let etag = response
        .headers()
        .get(ETAG)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        ensure!(bytes.len() + chunk.len() <= MAX_BYTES, "index too large");
        bytes.extend_from_slice(&chunk);
    }
    let envelope: Envelope<T> = serde_json::from_slice(&bytes)?;
    ensure!(envelope.retcode == 0, "public data request failed");
    Ok(Some((envelope.data, etag)))
}

async fn download(
    client: &Client,
    mut url: Url,
    kind: Dataset,
    cached: Option<Cached>,
    expected: Option<&str>,
    now: u64,
) -> Result<Option<Cached>> {
    if let Some(old) = &cached {
        let fresh = match expected {
            Some(version) => old.data.version() == Some(version),
            None => now.checked_sub(old.checked_at).is_some_and(|age| age < DAY),
        };
        if fresh {
            // The page already received this copy in its local read.
            return Ok(None);
        }
    }
    if let Some(version) = expected {
        url.query_pairs_mut().append_pair("version", version);
    }
    let etag = cached.as_ref().and_then(|c| c.etag.as_deref());
    let Some((data, etag)) = request::<Index>(client, url, etag).await? else {
        // A stale edge may still have the previous body despite a new manifest.
        ensure!(expected.is_none(), "index not updated yet");
        let mut old = cached.context("304 without an index")?;
        old.checked_at = now;
        return Ok(Some(old));
    };
    ensure!(data.valid(kind), "invalid index");
    if let Some(version) = expected {
        ensure!(
            data.version() == Some(version),
            "index differs from manifest"
        );
    } else if let Some(old) = cached {
        // Without a manifest target, a stale edge may return an older body.
        ensure!(data.updated_at() >= old.data.updated_at(), "stale index");
    }
    Ok(Some(Cached {
        root: None,
        checked_at: now,
        etag,
        data,
    }))
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PublicDataError {
    Unavailable,
    OpenLink,
}

#[tauri::command]
pub async fn public_index(
    app: AppHandle,
    kind: Dataset,
    refresh: bool,
) -> Result<Option<Index>, PublicDataError> {
    let path = app
        .path()
        .app_local_data_dir()
        .ok()
        .map(|dir| dir.join("cache/public").join(kind.file()));
    let Some(service) = app.try_state::<manifest::Service>() else {
        return Ok(path
            .as_deref()
            .filter(|_| !refresh)
            .and_then(|p| read(p, kind))
            .map(|c| c.data));
    };
    load_index(&service, path.as_deref(), kind, refresh, || {
        manifest::notify(&app)
    })
    .await
}

async fn load_index(
    service: &manifest::Service,
    path: Option<&Path>,
    kind: Dataset,
    refresh: bool,
    notify: impl FnOnce(),
) -> Result<Option<Index>, PublicDataError> {
    // Keep the accepted copy even if saving it fails. Later requests must revalidate that copy.
    let mut installed = service.installed(kind).lock().await;
    if installed.is_none() {
        *installed = path
            .and_then(|p| read(p, kind))
            .filter(|c| c.applies_to(&service.root));
    }
    if !refresh {
        return Ok(installed.as_ref().map(|c| c.data.clone()));
    }
    let expected = service.target(kind, installed.as_ref(), notify).await;
    let url = service
        .root
        .join(kind.suffix())
        .map_err(|_| PublicDataError::Unavailable)?;
    let Some(mut latest) = download(
        &service.client,
        url,
        kind,
        installed.clone(),
        expected.as_deref(),
        now(),
    )
    .await
    .map_err(|_| PublicDataError::Unavailable)?
    else {
        return Ok(None);
    };
    latest.root = Some(service.root.to_string());
    if let Some(path) = path
        && store(path, &latest).is_err()
    {
        tracing::warn!("public index not cached");
    }
    let data = latest.data.clone();
    *installed = Some(latest);
    Ok(Some(data))
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GuideSite {
    Miyoushe,
    Hoyolab,
}

fn topic_url(site: GuideSite, id: &str) -> Option<String> {
    valid_topic(id).then(|| match site {
        GuideSite::Miyoushe => format!("https://bbs.mihoyo.com/ys/strategy/channel/map/39/{id}?bbs_presentation_style=no_header"),
        GuideSite::Hoyolab => format!("https://www.hoyolab.com/guidelist?game_id=2&guide_id={id}"),
    })
}

#[tauri::command]
pub fn open_character_guide(site: GuideSite, id: String) -> Result<(), PublicDataError> {
    let url = topic_url(site, &id).ok_or(PublicDataError::OpenLink)?;
    crate::shell::open_url(url).map_err(|_| PublicDataError::OpenLink)
}

#[cfg(test)]
mod tests;
