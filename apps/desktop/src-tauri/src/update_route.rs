// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Where updates come from: GitHub, or the CNB mirror (cnb.cool), which
//! mainland China reaches far faster. The mirror's latest.json names its own
//! copies of the files, so a download comes from where the check went; the
//! updater checks their signatures either way.

use std::time::{Duration, Instant};

use reqwest::Client;
use reqwest::header::RANGE;
use serde::{Deserialize, Serialize};
use tauri::Url;

/// Also in tauri.conf.json, whose list only says whether updates are on.
const GITHUB_ENDPOINT: &str =
    "https://github.com/Capybara-sea/moongazer/releases/latest/download/latest.json";
/// The mirror marks a release its latest only once its files check out.
const CNB_ENDPOINT: &str =
    "https://cnb.cool/capybara_sea/moongazer/-/releases/latest/download/latest.json";
/// The installer's entry in latest.json, which the connection test samples.
const INSTALLER_TARGET: &str = "windows-x86_64";
const USER_AGENT: &str = concat!("Moongazer/", env!("CARGO_PKG_VERSION"));
/// How long a check may take before the next source is tried, and each part
/// of the connection test.
pub const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
/// The connection test reads this much of the installer, or what comes in time.
const SAMPLE_BYTES: u64 = 1 << 20;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Github,
    Cnb,
}

pub fn endpoint(source: Source) -> Url {
    let url = match source {
        Source::Github => GITHUB_ENDPOINT,
        Source::Cnb => CNB_ENDPOINT,
    };
    url.parse().expect("the endpoints are valid URLs")
}

/// The source a package comes from, by its host.
pub fn source_of(url: &Url) -> Source {
    if url.host_str() == Some("cnb.cool") {
        Source::Cnb
    } else {
        Source::Github
    }
}

/// How one source answered the connection test.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    source: Source,
    /// The newest version it names; none when its latest.json could not be read.
    version: Option<String>,
    /// How long reading its latest.json took.
    millis: Option<u64>,
    /// Bytes a second of the installer's first part, as a download would get it.
    speed: Option<u64>,
    /// Why it failed.
    error: Option<String>,
}

/// Tries both sources at once: reads each one's latest.json, then the start
/// of its installer, for how fast an update would come from it.
#[tauri::command]
pub async fn probe_update_sources() -> Vec<Probe> {
    // reqwest is built without a crypto provider; the updater installs ring.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = Client::builder()
        .user_agent(USER_AGENT)
        .timeout(CHECK_TIMEOUT)
        .build();
    let tasks = [Source::Github, Source::Cnb].map(|source| {
        let client = client.as_ref().map_err(|err| err.to_string()).cloned();
        tauri::async_runtime::spawn(async move {
            match client {
                Ok(client) => probe(&client, source).await,
                Err(error) => Probe::failed(source, None, error),
            }
        })
    });
    let mut probes = Vec::with_capacity(tasks.len());
    for (task, source) in tasks.into_iter().zip([Source::Github, Source::Cnb]) {
        probes.push(
            task.await
                .unwrap_or_else(|err| Probe::failed(source, None, err.to_string())),
        );
    }
    tracing::info!(
        reached = probes.iter().filter(|p| p.error.is_none()).count(),
        "update sources tested"
    );
    probes
}

impl Probe {
    fn failed(source: Source, version: Option<String>, error: String) -> Self {
        Self {
            source,
            version,
            millis: None,
            speed: None,
            error: Some(error),
        }
    }
}

async fn probe(client: &Client, source: Source) -> Probe {
    let started = Instant::now();
    let (version, installer) = match manifest(client, source).await {
        Ok(found) => found,
        Err(error) => return Probe::failed(source, None, error),
    };
    let millis = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    match sample(client, installer).await {
        Ok(speed) => Probe {
            source,
            version: Some(version),
            millis: Some(millis),
            speed: Some(speed),
            error: None,
        },
        Err(error) => Probe {
            millis: Some(millis),
            ..Probe::failed(source, Some(version), error)
        },
    }
}

/// The version latest.json names and its installer's address.
async fn manifest(client: &Client, source: Source) -> Result<(String, Url), String> {
    let json: serde_json::Value = client
        .get(endpoint(source))
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|err| err.to_string())?
        .json()
        .await
        .map_err(|err| err.to_string())?;
    let version = json["version"]
        .as_str()
        .ok_or("latest.json has no version")?;
    let installer = json["platforms"][INSTALLER_TARGET]["url"]
        .as_str()
        .ok_or("latest.json has no installer")?
        .parse::<Url>()
        .map_err(|err| err.to_string())?;
    Ok((version.to_owned(), installer))
}

/// Bytes a second over the first part of `url`; what came before the time
/// ran out counts too.
async fn sample(client: &Client, url: Url) -> Result<u64, String> {
    let started = Instant::now();
    let mut response = client
        .get(url)
        .header(RANGE, format!("bytes=0-{}", SAMPLE_BYTES - 1))
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|err| err.to_string())?;
    let mut read = 0u64;
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                read += chunk.len() as u64;
                if read >= SAMPLE_BYTES {
                    break;
                }
            }
            Ok(None) => break,
            Err(err) if err.is_timeout() && read > 0 => break,
            Err(err) => return Err(err.to_string()),
        }
    }
    let seconds = started.elapsed().as_secs_f64().max(0.001);
    // Whole bytes a second: a fraction of one says nothing more.
    Ok((read as f64 / seconds) as u64)
}
