// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The `icon` protocol: the page loads game icons by name from
//! `http://icon.localhost/<name>`. Each one is downloaded once, from Snap
//! Hutao's icon host, Enka, Project Amber or Nanoka, into
//! `cache/icons` in the app's local data directory, which
//! the portable build keeps in `app-data`. [`prefetch_icons`] downloads the
//! ones not cached yet ahead of time.

use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{Result, bail};
use reqwest::Client;
use serde::Serialize;
use tauri::http::header::{ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_TYPE};
use tauri::http::{HeaderValue, Request, Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, Runtime, UriSchemeContext, UriSchemeResponder};

pub const SCHEME: &str = "icon";
const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BYTES: usize = 4 << 20;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

const PREFETCH_EVENT: &str = "icon-prefetch";
/// Downloads at once in a prefetch, few enough to go easy on the hosts.
const PREFETCH_WORKERS: usize = 8;
/// Failures in a row that end a prefetch: the network or every host is down.
const PREFETCH_GIVE_UP: usize = 20;
/// Every so many icons a prefetch reports its progress.
const PREFETCH_REPORT_EVERY: usize = 25;

pub struct Icons {
    client: Client,
    /// Names every host answered 404 for today; asked again the next day,
    /// as the hosts add a new version's icons some time after it is out.
    missing: Mutex<Missing>,
    /// Counts prefetch starts and stops; a prefetch's workers stop once it
    /// is no longer theirs.
    prefetch: AtomicU64,
}

impl Icons {
    pub fn new() -> reqwest::Result<Self> {
        // reqwest is built without a crypto provider; the updater installs
        // this same one before its requests, and the first install wins.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = Client::builder()
            .user_agent(crate::user_agent::moongazer())
            .timeout(TIMEOUT)
            .build()?;
        Ok(Self {
            client,
            missing: Mutex::new(Missing {
                day: today(),
                names: HashSet::new(),
            }),
            prefetch: AtomicU64::new(0),
        })
    }

    fn missing(&self) -> MutexGuard<'_, Missing> {
        let mut missing = self.missing.lock().unwrap_or_else(|e| e.into_inner());
        let day = today();
        if missing.day != day {
            missing.day = day;
            missing.names.clear();
        }
        missing
    }

    fn current(&self, id: u64) -> bool {
        self.prefetch.load(Ordering::Relaxed) == id
    }
}

struct Missing {
    day: u64,
    names: HashSet<String>,
}

/// Days since the Unix epoch.
fn today() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs() / 86_400)
}

pub fn protocol<R: Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = ctx.app_handle().clone();
    let name = icon_name(request.uri().path()).to_owned();
    tauri::async_runtime::spawn(async move {
        responder.respond(serve(&app, &name).await);
    });
}

fn icon_name(path: &str) -> &str {
    path.split('/').nth(1).unwrap_or_default()
}

fn cache_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    Some(
        app.path()
            .app_local_data_dir()
            .ok()?
            .join("cache")
            .join("icons"),
    )
}

fn cached(dir: &Path, name: &str) -> PathBuf {
    let ext = if name.starts_with("Nanoka_") {
        "webp"
    } else {
        "png"
    };
    dir.join(format!("{name}.{ext}"))
}

async fn serve<R: Runtime>(app: &AppHandle<R>, name: &str) -> Response<Vec<u8>> {
    if !valid_name(name) {
        return status(StatusCode::BAD_REQUEST);
    }
    let Some(dir) = cache_dir(app) else {
        return status(StatusCode::INTERNAL_SERVER_ERROR);
    };
    if let Ok(bytes) = fs::read(cached(&dir, name))
        && (!name.starts_with("Nanoka_") || is_webp(&bytes))
    {
        return image(name, bytes);
    }
    let icons = app.state::<Icons>();
    if icons.missing().names.contains(name) {
        return status(StatusCode::NOT_FOUND);
    }
    match download(&icons, &dir, name, None).await {
        Download::Found(bytes) => image(name, bytes),
        Download::Missing => {
            icons.missing().names.insert(name.to_owned());
            status(StatusCode::NOT_FOUND)
        }
        Download::Failed => status(StatusCode::BAD_GATEWAY),
    }
}

/// How far a prefetch is. `done` counts the icons already cached and the ones
/// no host has.
#[derive(Clone, Copy, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prefetch {
    total: usize,
    done: usize,
    failed: usize,
    running: bool,
}

struct Run {
    id: u64,
    dir: PathBuf,
    total: usize,
    queue: Mutex<Vec<String>>,
    done: AtomicUsize,
    failed: AtomicUsize,
    failed_in_a_row: AtomicUsize,
    workers: AtomicUsize,
    started: Instant,
}

impl Run {
    fn progress(&self, running: bool) -> Prefetch {
        Prefetch {
            total: self.total,
            done: self.done.load(Ordering::Relaxed),
            failed: self.failed.load(Ordering::Relaxed),
            running,
        }
    }
}

/// Starts downloading every icon of `names` not cached yet, in place of any
/// prefetch still running, and tells how many there are to do. Progress
/// comes as [`PREFETCH_EVENT`]s; a failed icon is tried again by the next
/// prefetch.
#[tauri::command]
pub async fn prefetch_icons(app: AppHandle, names: Vec<String>) -> Prefetch {
    let id = app
        .state::<Icons>()
        .prefetch
        .fetch_add(1, Ordering::Relaxed)
        + 1;
    let Some(dir) = cache_dir(&app) else {
        return Prefetch::default();
    };
    let names: HashSet<String> = names.into_iter().filter(|name| valid_name(name)).collect();
    let total = names.len();
    // Some 5,000 files are looked for: on a thread of their own, as a command
    // that is not async would on the window's.
    let scan = {
        let app = app.clone();
        let dir = dir.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let icons = app.state::<Icons>();
            let missing = {
                let mut missing = icons.missing();
                missing.names.extend(read_missing(&dir));
                missing.names.clone()
            };
            names
                .into_iter()
                .filter(|name| !missing.contains(name) && !cached(&dir, name).exists())
                .collect::<Vec<_>>()
        })
    };
    let Ok(queue) = scan.await else {
        return Prefetch::default();
    };
    let icons = app.state::<Icons>();
    // Stopped, or another started, while the files were looked for.
    if !icons.current(id) {
        return Prefetch::default();
    }
    let left = queue.len();
    let run = Arc::new(Run {
        id,
        dir,
        total,
        done: AtomicUsize::new(total - left),
        queue: Mutex::new(queue),
        failed: AtomicUsize::new(0),
        failed_in_a_row: AtomicUsize::new(0),
        workers: AtomicUsize::new(PREFETCH_WORKERS),
        started: Instant::now(),
    });
    if left == 0 {
        return run.progress(false);
    }
    tracing::info!(total = run.total, left, "icon prefetch started");
    for _ in 0..PREFETCH_WORKERS {
        tauri::async_runtime::spawn(prefetch(app.clone(), run.clone()));
    }
    run.progress(true)
}

#[tauri::command]
pub fn stop_icon_prefetch(app: AppHandle) {
    app.state::<Icons>()
        .prefetch
        .fetch_add(1, Ordering::Relaxed);
}

async fn prefetch<R: Runtime>(app: AppHandle<R>, run: Arc<Run>) {
    let icons = app.state::<Icons>();
    let current = || icons.current(run.id);
    while current() && run.failed_in_a_row.load(Ordering::Relaxed) < PREFETCH_GIVE_UP {
        let next = run.queue.lock().unwrap_or_else(|e| e.into_inner()).pop();
        let Some(name) = next else { break };
        let got = match download(&icons, &run.dir, &name, Some(run.id)).await {
            Download::Found(_) => true,
            Download::Missing => {
                icons.missing().names.insert(name);
                true
            }
            Download::Failed => false,
        };
        if got {
            run.done.fetch_add(1, Ordering::Relaxed);
            run.failed_in_a_row.store(0, Ordering::Relaxed);
        } else {
            run.failed.fetch_add(1, Ordering::Relaxed);
            run.failed_in_a_row.fetch_add(1, Ordering::Relaxed);
        }
        let progress = run.progress(true);
        if current() && (progress.done + progress.failed).is_multiple_of(PREFETCH_REPORT_EVERY) {
            let _ = app.emit(PREFETCH_EVENT, progress);
        }
    }
    // The last worker out says where the prefetch ended.
    if run.workers.fetch_sub(1, Ordering::Relaxed) == 1 && current() {
        let progress = run.progress(false);
        tracing::info!(
            total = progress.total,
            done = progress.done,
            failed = progress.failed,
            gave_up = run.failed_in_a_row.load(Ordering::Relaxed) >= PREFETCH_GIVE_UP,
            secs = run.started.elapsed().as_secs(),
            "icon prefetch finished"
        );
        if let Err(err) = write_missing(&run.dir, &icons.missing().names) {
            tracing::warn!(error = %err, "saving the missing icons failed");
        }
        let _ = app.emit(PREFETCH_EVENT, progress);
    }
}

/// Names no host had, kept for the next prefetches so they are not asked for
/// at every start. The first line is the app's version and the day: a new
/// version, with new game data, asks again, and so does the next day.
const MISSING_FILE: &str = "missing.txt";
const VERSION: &str = env!("CARGO_PKG_VERSION");

fn stamp() -> String {
    format!("{VERSION} {}", today())
}

fn read_missing(dir: &Path) -> Vec<String> {
    let Ok(text) = fs::read_to_string(dir.join(MISSING_FILE)) else {
        return Vec::new();
    };
    let mut lines = text.lines();
    if lines.next() != Some(stamp().as_str()) {
        return Vec::new();
    }
    lines
        .filter(|name| valid_name(name))
        .map(str::to_owned)
        .collect()
}

fn write_missing(dir: &Path, names: &HashSet<String>) -> io::Result<()> {
    let mut names: Vec<&str> = names.iter().map(String::as_str).collect();
    names.sort_unstable();
    fs::create_dir_all(dir)?;
    fs::write(
        dir.join(MISSING_FILE),
        std::iter::once(stamp().as_str())
            .chain(names)
            .collect::<Vec<_>>()
            .join("\n"),
    )
}

fn valid_name(name: &str) -> bool {
    (1..=128).contains(&name.len())
        && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        && (!name.starts_with("Nanoka_") || nanoka_url(name).is_some())
}

/// Star Rail uses catalog IDs, Zenless uses the icon names from its game tables.
fn nanoka_url(name: &str) -> Option<String> {
    let (kind, id) = name.strip_prefix("Nanoka_")?.split_once('_')?;
    let digits = |s: &str, len| s.len() == len && s.bytes().all(|b| b.is_ascii_digit());
    let path = match kind {
        "banner" if matches!(id, "hsr" | "zzz") => {
            return Some(format!("https://nanoka.cc/images/{id}.webp"));
        }
        "avatar" if digits(id, 4) => format!("hsr/avatarroundicon/{id}"),
        "cone" if digits(id, 5) => format!("hsr/lightconemediumicon/{id}"),
        "relic" => {
            let (set, slot) = id.split_once('_')?;
            if !digits(set, 3) || !matches!(slot, "1" | "2" | "3" | "4" | "5" | "6") {
                return None;
            }
            format!("hsr/relicfigures/IconRelic_{id}")
        }
        "zzz"
            if ["IconRoleCircle", "Weapon_", "Suit"]
                .iter()
                .any(|prefix| id.starts_with(prefix)) =>
        {
            // The protocol accepts underscores in place of the ampersand in this suit's name.
            format!("zzz/{}", id.replace("_amp_", "&"))
        }
        _ => return None,
    };
    Some(format!("https://static.nanoka.cc/assets/{path}.webp"))
}

fn image(name: &str, bytes: Vec<u8>) -> Response<Vec<u8>> {
    let mut response = Response::new(bytes);
    let headers = response.headers_mut();
    let mime = if name.starts_with("Nanoka_") {
        "image/webp"
    } else {
        "image/png"
    };
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(mime));
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("max-age=31536000, immutable"),
    );
    // Lets a CSS mask, which loads across origins, read the white glyphs.
    headers.insert(ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    response
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = code;
    response
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Host {
    /// Snap Hutao's icon host, quicker from mainland China.
    Snap,
    Enka,
    /// Project Amber.
    Yatta,
    Nanoka,
}

impl Host {
    fn label(self) -> &'static str {
        match self {
            Self::Snap => "snap",
            Self::Enka => "enka",
            Self::Yatta => "yatta",
            Self::Nanoka => "nanoka",
        }
    }

    /// Snap's host answers an icon it lacks with a 200 HTML page, not a 404.
    fn page_means_missing(self, content_type: Option<&str>) -> bool {
        matches!(self, Self::Snap) && content_type.is_some_and(|t| t.starts_with("text/html"))
    }

    fn url(self, name: &str) -> String {
        match self {
            Self::Nanoka => nanoka_url(name).expect("only validated Nanoka names use this host"),
            Self::Snap => {
                let dir = snap_dir(name).unwrap_or_default();
                format!("https://static-tiny.snapgenshin.cn/{dir}/{name}.png")
            }
            Self::Enka => format!("https://enka.network/ui/{name}.png"),
            Self::Yatta => {
                let dir = if name.starts_with("UI_RelicIcon_") {
                    "reliquary/"
                } else if name.starts_with("UI_NameCard") {
                    "namecard/"
                } else if name.starts_with("UI_AchievementIcon_") {
                    "achievement/"
                } else if name.starts_with("UI_Homeworld_") {
                    "furniture/"
                } else if name.starts_with("UI_AnimalIcon_") {
                    "monster/"
                } else if name.starts_with("UI_Home_Suite_") {
                    "furnitureSuite/"
                } else {
                    ""
                };
                format!("https://gi.yatta.moe/assets/UI/{dir}{name}.png")
            }
        }
    }
}

/// The folder Snap Hutao's icon host keeps an icon in, as its
/// `/meta.json` lists them, or `None` for the kinds it does not have:
/// furnishings and profile frame icons among them.
fn snap_dir(name: &str) -> Option<&'static str> {
    const DIRS: [(&str, &str); 17] = [
        ("UI_AvatarIcon_", "AvatarIcon"),
        // The game's question mark, apart from the other items' icons.
        ("UI_ItemIcon_None", "Bg"),
        ("UI_ItemIcon_", "ItemIcon"),
        ("UI_Talent_", "Talent"),
        ("UI_RelicIcon_", "RelicIcon"),
        ("UI_EquipIcon_", "EquipIcon"),
        ("UI_Home_Suite_", "HomeSuite"),
        ("UI_AchievementIcon_", "AchievementIcon"),
        ("UI_NameCardPic_", "NameCardPic"),
        ("Skill_", "Skill"),
        ("UI_Beyd_Avatar_", "BeydAvatar"),
        ("UI_Beyd_HallThemeIcon_", "BeydHallThemeIcon"),
        ("UI_MonsterIcon_", "MonsterIcon"),
        ("UI_GachaTypeIcon_", "GachaTypeIcon"),
        ("UI_BtnIcon_RelicType", "RelicTypeIcon"),
        ("UI_ChapterIcon_", "ChapterIcon"),
        // The elements' white glyphs, which no other host has.
        ("UI_Icon_Element_", "IconElement"),
    ];
    // The Lunar Arcana: a compact face (_01), its full art (_01_1), the back and the background.
    if let Some(card) = name.strip_prefix("UI_RoleCombat_Tarot_") {
        return Some(match card {
            "Back" => "Tarot/UI/CardElements",
            _ if card.ends_with("_1") => "Tarot/Cards",
            _ => "Tarot/UI/CompactCards",
        });
    }
    if name.starts_with("UI_Bg_RoleCombat_Tarot_") {
        return Some("Tarot/UI/Backgrounds");
    }
    DIRS.iter()
        .find(|(prefix, _)| name.starts_with(prefix))
        .map(|&(_, dir)| dir)
}

/// Snap Hutao's host goes first for the icons it has. After it, item, profile
/// frame and achievement goal icons try Project Amber first: Enka is missing
/// some of them, 33 of the 75 goal icons among them.
/// So does name card art, which Enka has only at half size. Enka has no
/// furnishing or furnishing set icons, and only half of the animals one can place.
fn hosts(name: &str) -> Vec<Host> {
    if name.starts_with("Nanoka_") {
        return vec![Host::Nanoka];
    }
    let snap = snap_dir(name).map(|_| Host::Snap);
    const AMBER_FIRST: [&str; 7] = [
        "UI_ItemIcon_",
        "UI_AvatarFrameIcon_",
        "UI_NameCardPic_",
        "UI_AchievementIcon_",
        "UI_Homeworld_",
        "UI_Home_Suite_",
        "UI_AnimalIcon_",
    ];
    let rest = if AMBER_FIRST.iter().any(|prefix| name.starts_with(prefix)) {
        [Host::Yatta, Host::Enka]
    } else {
        [Host::Enka, Host::Yatta]
    };
    snap.into_iter().chain(rest).collect()
}

enum Download {
    Found(Vec<u8>),
    /// Every host answered 404.
    Missing,
    Failed,
}

/// Tries each host in turn and caches the first icon found in `dir`. A prefetch
/// logs failures and a summary in place of a message for every icon.
async fn download(icons: &Icons, dir: &Path, name: &str, prefetch: Option<u64>) -> Download {
    let log = prefetch.is_none();
    let mut missing = true;
    for host in hosts(name) {
        let started = Instant::now();
        match fetch(icons, host, &host.url(name), prefetch).await {
            Ok(Some(bytes)) => {
                if log {
                    tracing::info!(
                        host = host.label(),
                        bytes = bytes.len(),
                        ms = started.elapsed().as_millis(),
                        "icon downloaded"
                    );
                }
                if let Err(err) = store(dir, name, &bytes) {
                    tracing::warn!(error = %err, "caching an icon failed");
                }
                return Download::Found(bytes);
            }
            Ok(None) => {}
            Err(err) => {
                missing = false;
                tracing::warn!(
                    host = host.label(),
                    ms = started.elapsed().as_millis(),
                    error = %format!("{err:#}"),
                    "icon download failed"
                );
            }
        }
    }
    if missing {
        if log {
            tracing::info!("icon missing on every host");
        }
        Download::Missing
    } else {
        Download::Failed
    }
}

/// Nanoka has no second host to try after a connection failure. Retry only
/// interrupted transfers, leaving HTTP errors and missing images alone.
async fn fetch(
    icons: &Icons,
    host: Host,
    url: &str,
    prefetch: Option<u64>,
) -> Result<Option<Vec<u8>>> {
    let mut delays = [500, 1500].into_iter();
    loop {
        let result = fetch_once(&icons.client, host, url).await;
        if host == Host::Nanoka
            && let Err(error) = &result
            && let Some(err) = error.downcast_ref::<reqwest::Error>()
            // A closed connection while reading a chunk is reported as a decode error.
            && (err.is_request() || err.is_timeout() || err.is_decode())
            && let Some(ms) = delays.next()
        {
            tokio::time::sleep(Duration::from_millis(ms)).await;
            if prefetch.is_none_or(|id| icons.current(id)) {
                continue;
            }
        }
        return result;
    }
}

/// Errors leave out the URL, which names the icon.
async fn fetch_once(client: &Client, host: Host, url: &str) -> Result<Option<Vec<u8>>> {
    let mut request = client.get(url);
    if url.starts_with("https://nanoka.cc/images/") {
        request = request.timeout(Duration::from_secs(120));
    }
    let mut response = request.send().await.map_err(reqwest::Error::without_url)?;
    match response.status() {
        StatusCode::OK => {
            let content_type = response.headers().get(reqwest::header::CONTENT_TYPE);
            if host.page_means_missing(content_type.and_then(|t| t.to_str().ok())) {
                return Ok(None);
            }
        }
        StatusCode::NOT_FOUND => return Ok(None),
        status => bail!("status {status}"),
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(reqwest::Error::without_url)?
    {
        if bytes.len() + chunk.len() > MAX_BYTES {
            bail!("more than {MAX_BYTES} bytes");
        }
        bytes.extend_from_slice(&chunk);
    }
    if host == Host::Nanoka {
        if !is_webp(&bytes) {
            bail!("not a WebP");
        }
    } else if !is_png(&bytes) {
        bail!("not a PNG");
    }
    Ok(Some(bytes))
}

fn is_png(bytes: &[u8]) -> bool {
    bytes.starts_with(PNG_SIGNATURE)
}

fn is_webp(bytes: &[u8]) -> bool {
    let [b'R', b'I', b'F', b'F', a, b, c, d, body @ ..] = bytes else {
        return false;
    };
    body.len() == u32::from_le_bytes([*a, *b, *c, *d]) as usize
        && body.starts_with(b"WEBPVP8")
        && matches!(body.get(7), Some(b' ' | b'L' | b'X'))
}

/// Writes through a file of its own, then renames it into place, so two
/// requests for the same icon, even from two running apps, never mix their
/// writes.
fn store(dir: &Path, name: &str, bytes: &[u8]) -> io::Result<()> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    fs::create_dir_all(dir)?;
    let n = NEXT.fetch_add(1, Ordering::Relaxed);
    let temp = dir.join(format!("{name}.{}.{n}.tmp", std::process::id()));
    let result = fs::write(&temp, bytes).and_then(|()| fs::rename(&temp, cached(dir, name)));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nanoka_icons_stay_on_their_own_host() {
        for (name, path) in [
            ("Nanoka_avatar_1001", "hsr/avatarroundicon/1001"),
            ("Nanoka_cone_20000", "hsr/lightconemediumicon/20000"),
            ("Nanoka_relic_301_5", "hsr/relicfigures/IconRelic_301_5"),
            ("Nanoka_zzz_IconRoleCircle01", "zzz/IconRoleCircle01"),
            ("Nanoka_zzz_Weapon_B_Common_01", "zzz/Weapon_B_Common_01"),
            (
                "Nanoka_zzz_SuitBranch_amp_BladeSong",
                "zzz/SuitBranch&BladeSong",
            ),
        ] {
            assert!(valid_name(name));
            assert_eq!(hosts(name), [Host::Nanoka]);
            assert_eq!(
                Host::Nanoka.url(name),
                format!("https://static.nanoka.cc/assets/{path}.webp")
            );
        }
        for game in ["hsr", "zzz"] {
            let name = format!("Nanoka_banner_{game}");
            assert!(valid_name(&name));
            assert_eq!(
                Host::Nanoka.url(&name),
                format!("https://nanoka.cc/images/{game}.webp")
            );
        }
        for name in [
            "Nanoka_banner_gi",
            "Nanoka_avatar_test",
            "Nanoka_zzz_Weapon_../file",
            "Nanoka_cone_1",
            "Nanoka_relic_101_7",
            "Nanoka_zzz_1011",
        ] {
            assert!(!valid_name(name));
        }
    }

    #[test]
    fn webp_cache_distinguishes_formats_and_rejects_partial_downloads() {
        let bytes = b"RIFF\x0c\0\0\0WEBPVP8X\0\0\0\0";
        assert!(is_webp(bytes));
        assert!(!is_webp(&bytes[..16]));
        assert!(!is_webp(b"RIFF\x08\0\0\0WAVEdata"));
        assert!(!is_webp(PNG_SIGNATURE));
        let dir = Path::new("icons");
        for (name, ext, mime) in [
            ("Nanoka_banner_zzz", "webp", "image/webp"),
            ("UI_ItemIcon_None", "png", "image/png"),
        ] {
            assert_eq!(cached(dir, name), dir.join(format!("{name}.{ext}")));
            assert_eq!(image(name, vec![]).headers()[CONTENT_TYPE], mime);
        }
    }

    #[test]
    fn nanoka_retries_stalls_and_dropped_transfers_but_not_missing_icons() -> Result<()> {
        use std::io::{BufRead, BufReader, Write};
        use std::net::TcpListener;

        let mut icons = Icons::new()?;
        icons.client = Client::builder()
            .no_proxy()
            .timeout(Duration::from_millis(500))
            .build()?;
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let url = format!("http://{}/icon", listener.local_addr()?);
        let server = std::thread::spawn(move || -> Result<()> {
            // Leave the first request unanswered until its client times out.
            let (_stalled, _) = listener.accept()?;
            for reply in [
                "HTTP/1.1 200 OK\r\nContent-Length: 20\r\nConnection: close\r\n\r\nRIFF",
                "HTTP/1.1 200 OK\r\nContent-Length: 20\r\nConnection: close\r\n\r\nRIFF\x0c\0\0\0WEBPVP8X\0\0\0\0",
                "HTTP/1.1 200 OK\r\nContent-Length: 20\r\nConnection: close\r\n\r\nRIFF",
                "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            ] {
                let (mut socket, _) = listener.accept()?;
                for line in BufReader::new(&socket).lines() {
                    if line?.is_empty() {
                        break;
                    }
                }
                socket.write_all(reply.as_bytes())?;
            }
            Ok(())
        });
        let request = |id| tauri::async_runtime::block_on(fetch(&icons, Host::Nanoka, &url, id));
        assert!(request(Some(0))?.as_deref().is_some_and(is_webp));
        // A cancelled prefetch must not retry and consume the following 404.
        icons.prefetch.fetch_add(1, Ordering::Relaxed);
        assert!(request(Some(0)).is_err());
        assert!(request(None)?.is_none());
        server.join().expect("test server completed")?;
        Ok(())
    }

    #[test]
    fn names_are_ascii_letters_digits_and_underscores() {
        assert!(valid_name("UI_AvatarIcon_Shougun"));
        assert!(valid_name(&"a".repeat(128)));
        let long = "a".repeat(129);
        for name in [
            "",
            "UI_Icon.png",
            "..",
            "UI%20Icon",
            "UI-Icon",
            "UI_\u{00e9}",
            &long,
        ] {
            assert!(!valid_name(name), "{name}");
        }
    }

    #[test]
    fn only_the_first_path_segment_names_the_icon() {
        assert_eq!(
            icon_name("/UI_Gacha_AvatarIcon_Shougun"),
            "UI_Gacha_AvatarIcon_Shougun"
        );
        assert_eq!(icon_name("/UI_Icon/more"), "UI_Icon");
        assert_eq!(icon_name("/"), "");
        assert_eq!(icon_name(""), "");
    }

    #[test]
    fn snap_goes_first_then_item_frame_and_name_card_icons_try_project_amber() {
        use Host::{Enka, Snap, Yatta};
        assert_eq!(hosts("UI_Icon_Element_Ice"), [Snap, Enka, Yatta]);
        assert_eq!(hosts("UI_AvatarFrameIcon_001"), [Yatta, Enka]);
        assert_eq!(
            hosts("UI_Homeworld_Exterior_Common_Plant_Tree_01_Lod0"),
            [Yatta, Enka]
        );
        assert_eq!(hosts("UI_AnimalIcon_Cat_02"), [Yatta, Enka]);
        assert_eq!(hosts("UI_ItemIcon_202"), [Snap, Yatta, Enka]);
        assert_eq!(hosts("UI_NameCardPic_Bp1_P"), [Snap, Yatta, Enka]);
        assert_eq!(hosts("UI_AchievementIcon_A016"), [Snap, Yatta, Enka]);
        assert_eq!(hosts("UI_Home_Suite_Camp_01"), [Snap, Yatta, Enka]);
        assert_eq!(hosts("UI_AvatarIcon_Shougun"), [Snap, Enka, Yatta]);
        assert_eq!(hosts("UI_RelicIcon_15031_4"), [Snap, Enka, Yatta]);
        assert_eq!(hosts("Skill_A_Catalyst_MD"), [Snap, Enka, Yatta]);
    }

    #[test]
    fn only_snaps_html_page_means_an_icon_is_missing() {
        assert!(Host::Snap.page_means_missing(Some("text/html; charset=utf-8")));
        assert!(!Host::Snap.page_means_missing(Some("image/png")));
        assert!(!Host::Snap.page_means_missing(None));
        assert!(!Host::Enka.page_means_missing(Some("text/html")));
    }

    #[test]
    fn urls_follow_each_hosts_layout() {
        assert_eq!(
            Host::Snap.url("UI_Talent_S_Shougun_01"),
            "https://static-tiny.snapgenshin.cn/Talent/UI_Talent_S_Shougun_01.png"
        );
        assert_eq!(
            Host::Snap.url("Skill_A_00"),
            "https://static-tiny.snapgenshin.cn/Skill/Skill_A_00.png"
        );
        assert_eq!(
            Host::Snap.url("UI_ItemIcon_None"),
            "https://static-tiny.snapgenshin.cn/Bg/UI_ItemIcon_None.png"
        );
        assert_eq!(
            Host::Snap.url("UI_RoleCombat_Tarot_11"),
            "https://static-tiny.snapgenshin.cn/Tarot/UI/CompactCards/UI_RoleCombat_Tarot_11.png"
        );
        assert_eq!(
            Host::Snap.url("UI_RoleCombat_Tarot_01_1"),
            "https://static-tiny.snapgenshin.cn/Tarot/Cards/UI_RoleCombat_Tarot_01_1.png"
        );
        assert_eq!(
            Host::Snap.url("UI_RoleCombat_Tarot_Back"),
            "https://static-tiny.snapgenshin.cn/Tarot/UI/CardElements/UI_RoleCombat_Tarot_Back.png"
        );
        assert_eq!(
            Host::Snap.url("UI_Bg_RoleCombat_Tarot_01"),
            "https://static-tiny.snapgenshin.cn/Tarot/UI/Backgrounds/UI_Bg_RoleCombat_Tarot_01.png"
        );
        assert!(valid_name("UI_RoleCombat_Tarot_22_1"));
        assert_eq!(
            Host::Snap.url("UI_ChapterIcon_Diluc"),
            "https://static-tiny.snapgenshin.cn/ChapterIcon/UI_ChapterIcon_Diluc.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_Homeworld_Exterior_Common_Plant_Tree_01_Lod0"),
            "https://gi.yatta.moe/assets/UI/furniture/UI_Homeworld_Exterior_Common_Plant_Tree_01_Lod0.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_AnimalIcon_Cat_02"),
            "https://gi.yatta.moe/assets/UI/monster/UI_AnimalIcon_Cat_02.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_Home_Suite_Camp_01"),
            "https://gi.yatta.moe/assets/UI/furnitureSuite/UI_Home_Suite_Camp_01.png"
        );
        assert_eq!(
            Host::Enka.url("UI_RelicIcon_15031_4"),
            "https://enka.network/ui/UI_RelicIcon_15031_4.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_RelicIcon_15031_4"),
            "https://gi.yatta.moe/assets/UI/reliquary/UI_RelicIcon_15031_4.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_NameCardPic_Bp1_P"),
            "https://gi.yatta.moe/assets/UI/namecard/UI_NameCardPic_Bp1_P.png"
        );
        assert_eq!(
            Host::Snap.url("UI_Icon_Element_Ice"),
            "https://static-tiny.snapgenshin.cn/IconElement/UI_Icon_Element_Ice.png"
        );
        assert_eq!(
            Host::Yatta.url("UI_AchievementIcon_A001"),
            "https://gi.yatta.moe/assets/UI/achievement/UI_AchievementIcon_A001.png"
        );
    }

    #[test]
    fn missing_icons_are_remembered_for_the_day_and_the_version() {
        let dir = std::env::temp_dir().join(format!("moongazer-missing-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        assert!(read_missing(&dir).is_empty());
        let names: HashSet<String> = ["UI_ItemIcon_1", "UI_ItemIcon_2"].map(str::to_owned).into();
        write_missing(&dir, &names).unwrap();
        let read: HashSet<String> = read_missing(&dir).into_iter().collect();
        assert_eq!(read, names);
        let yesterday = format!("{VERSION} {}\nUI_ItemIcon_1", today() - 1);
        fs::write(dir.join(MISSING_FILE), yesterday).unwrap();
        assert!(read_missing(&dir).is_empty());
        fs::write(
            dir.join(MISSING_FILE),
            format!("0.0.0 {}\nUI_ItemIcon_1", today()),
        )
        .unwrap();
        assert!(read_missing(&dir).is_empty());
        fs::write(dir.join(MISSING_FILE), format!("{}\n../x\nUI_A", stamp())).unwrap();
        assert_eq!(read_missing(&dir), ["UI_A"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_bodies_with_the_png_signature_are_icons() {
        assert!(is_png(b"\x89PNG\r\n\x1a\nrest"));
        assert!(!is_png(b"<!DOCTYPE html>"));
        assert!(!is_png(b"\x89PNG"));
        assert!(!is_png(b""));
    }

    #[test]
    #[ignore = "downloads from the icon hosts"]
    fn icons_are_downloaded_into_the_cache() {
        let dir = std::env::temp_dir().join(format!("moongazer-icons-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let icons = Icons::new().unwrap();
        for name in ["UI_Icon_Element_Ice", "UI_AvatarIcon_Shougun"] {
            let downloaded = tauri::async_runtime::block_on(download(&icons, &dir, name, None));
            let Download::Found(bytes) = downloaded else {
                panic!("{name} was not downloaded");
            };
            let cached = fs::read(dir.join(format!("{name}.png"))).unwrap();
            assert!(cached == bytes, "{name} was cached differently");
        }
        let leftovers = fs::read_dir(&dir).unwrap().count();
        assert_eq!(leftovers, 2);
        fs::remove_dir_all(dir).unwrap();
    }
}
