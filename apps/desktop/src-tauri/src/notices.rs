// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The game's event notices, for the home page: the wishes and events the
//! in-game announcement board lists, read from its public API (the one the
//! board's web page calls; no login, and a placeholder UID, never the
//! player's). The list is kept in `cache/notices` in the app's local data
//! directory and shown from there when the API cannot be reached. Banner
//! images come through the `notice` protocol, `http://notice.localhost/<file>`,
//! each downloaded once into the same folder.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use chrono::{FixedOffset, NaiveDateTime, TimeZone};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::http::header::{CACHE_CONTROL, CONTENT_TYPE};
use tauri::http::{HeaderValue, Request, Response, StatusCode};
use tauri::{AppHandle, Manager, Runtime, UriSchemeContext, UriSchemeResponder};

pub const SCHEME: &str = "notice";
const TIMEOUT: Duration = Duration::from_secs(20);
const MAX_LIST_BYTES: usize = 8 << 20;
const MAX_IMAGE_BYTES: usize = 8 << 20;
/// The board's group of event notices; 2 is the game's notices, 26 Miliastra Wonderland's.
const EVENTS_GROUP: i64 = 1;
/// Wishes are tagged "gacha" on the mainland board; the global board's tags are numbers.
const WISH_TAGS: [&str; 2] = ["\u{626d}\u{86cb}", "2"];
/// Any UID gives the same list; the board leaves the event group empty without one.
const PLACEHOLDER_UID: &str = "100000000";
const DAY: i64 = 86_400_000;

/// The server a list is for, as the board names it.
#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Region {
    CnGf01,
    OsUsa,
    OsEuro,
    OsAsia,
    OsCht,
}

impl Region {
    fn name(self) -> &'static str {
        match self {
            Self::CnGf01 => "cn_gf01",
            Self::OsUsa => "os_usa",
            Self::OsEuro => "os_euro",
            Self::OsAsia => "os_asia",
            Self::OsCht => "os_cht",
        }
    }

    fn url(self, method: &str, lang: Lang) -> String {
        let (host, biz, lang) = if self == Self::CnGf01 {
            ("https://hk4e-api.mihoyo.com", "hk4e_cn", "zh-cn")
        } else {
            (
                "https://sg-hk4e-api.hoyoverse.com",
                "hk4e_global",
                lang.code(),
            )
        };
        format!(
            "{host}/common/{biz}/announcement/api/{method}?game=hk4e&game_biz={biz}&lang={lang}\
             &bundle_id={biz}&platform=pc&region={}&level=60&channel_id=1&uid={PLACEHOLDER_UID}",
            self.name()
        )
    }
}

/// The page's language; the mainland board is in Chinese only.
#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Zh,
    En,
}

impl Lang {
    fn code(self) -> &'static str {
        match self {
            Self::Zh => "zh-cn",
            Self::En => "en-us",
        }
    }
}

/// One wish or event. Times are milliseconds since the epoch.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Notice {
    pub id: u64,
    pub wish: bool,
    /// The board's short title: an event's name in brackets.
    pub name: String,
    /// The full title: the short one and what the event offers.
    pub title: String,
    pub start: i64,
    pub end: i64,
    /// The banner's file name under the `notice` protocol.
    pub image: Option<String>,
    /// The body by its headings; lists cached before these were kept have none.
    #[serde(default)]
    pub sections: Vec<Section>,
}

/// A part of a notice's body under one heading; the heading is empty for what comes before the first.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Section {
    pub heading: String,
    pub lines: Vec<String>,
    /// Pictures in it, by their file names under the `notice` protocol.
    pub images: Vec<String>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cached {
    fetched_at: i64,
    notices: Vec<Notice>,
    /// Each banner's file name and where it is downloaded from.
    images: HashMap<String, String>,
}

/// What the page gets: the newest list, when it was read, and whether this
/// read failed (the list is then the cached one, if any).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoticeList {
    notices: Vec<Notice>,
    fetched_at: Option<i64>,
    failed: bool,
}

pub struct Notices {
    client: Client,
    /// Banner file names and their URLs, from the lists read so far.
    images: Mutex<HashMap<String, String>>,
}

impl Notices {
    pub fn new() -> reqwest::Result<Self> {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = Client::builder()
            .user_agent(crate::user_agent::moongazer())
            .timeout(TIMEOUT)
            .build()?;
        Ok(Self {
            client,
            images: Mutex::default(),
        })
    }

    fn images(&self) -> MutexGuard<'_, HashMap<String, String>> {
        self.images.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn cache_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    Some(
        app.path()
            .app_local_data_dir()
            .ok()?
            .join("cache")
            .join("notices"),
    )
}

fn list_file(dir: &Path, region: Region, lang: Lang) -> PathBuf {
    let lang = if region == Region::CnGf01 {
        Lang::Zh
    } else {
        lang
    };
    dir.join(format!("{}-{}.json", region.name(), lang.code()))
}

fn read_cached(path: &Path) -> Option<Cached> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// The cached list, without reading the API.
#[tauri::command]
pub fn cached_notices(app: AppHandle, region: Region, lang: Lang) -> NoticeList {
    let cached = cache_dir(&app).and_then(|dir| read_cached(&list_file(&dir, region, lang)));
    match cached {
        Some(cached) => {
            app.state::<Notices>().images().extend(cached.images);
            NoticeList {
                notices: cached.notices,
                fetched_at: Some(cached.fetched_at),
                failed: false,
            }
        }
        None => NoticeList {
            notices: Vec::new(),
            fetched_at: None,
            failed: false,
        },
    }
}

/// Reads the list from the API and caches it, or answers the cached one and
/// `failed` when it cannot be read.
#[tauri::command]
pub async fn fetch_notices(app: AppHandle, region: Region, lang: Lang) -> NoticeList {
    let notices = app.state::<Notices>();
    let Some(dir) = cache_dir(&app) else {
        return NoticeList {
            notices: Vec::new(),
            fetched_at: None,
            failed: true,
        };
    };
    let path = list_file(&dir, region, lang);
    match read_list(&notices.client, region, lang).await {
        Ok(cached) => {
            notices.images().extend(cached.images.clone());
            if let Err(err) = store_list(&path, &cached) {
                tracing::warn!(error = %err, "notices not cached");
            }
            remove_unused_images(&dir);
            NoticeList {
                notices: cached.notices,
                fetched_at: Some(cached.fetched_at),
                failed: false,
            }
        }
        Err(err) => {
            tracing::warn!(error = %format!("{err:#}"), "notices not read");
            let mut list = cached_notices(app.clone(), region, lang);
            list.failed = true;
            list
        }
    }
}

async fn read_list(client: &Client, region: Region, lang: Lang) -> Result<Cached> {
    let list = get_json(client, &region.url("getAnnList", lang))
        .await
        .context("list")?;
    let content = get_json(client, &region.url("getAnnContent", lang))
        .await
        .context("content")?;
    let mut cached = parse(&list, &content)?;
    cached.fetched_at = chrono::Utc::now().timestamp_millis();
    Ok(cached)
}

async fn get_json(client: &Client, url: &str) -> Result<Value> {
    let bytes = get(client, url, MAX_LIST_BYTES).await?;
    let value: Value = serde_json::from_slice(&bytes)?;
    match value.get("retcode").and_then(Value::as_i64) {
        Some(0) => Ok(value),
        code => bail!("retcode {code:?}"),
    }
}

async fn get(client: &Client, url: &str, max: usize) -> Result<Vec<u8>> {
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(reqwest::Error::without_url)?;
    if response.status() != StatusCode::OK {
        bail!("status {}", response.status());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(reqwest::Error::without_url)?
    {
        if bytes.len() + chunk.len() > max {
            bail!("more than {max} bytes");
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn store_list(path: &Path, cached: &Cached) -> Result<()> {
    store(path, &serde_json::to_vec(cached)?)?;
    Ok(())
}

/// Writes through a file of its own, then renames it into place.
fn store(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let n = NEXT.fetch_add(1, Ordering::Relaxed);
    let temp = path.with_extension(format!("{}.{n}.tmp", std::process::id()));
    let result = fs::write(&temp, bytes).and_then(|()| fs::rename(&temp, path));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// Deletes banners no cached list names any more.
fn remove_unused_images(dir: &Path) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut used = HashSet::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().is_some_and(|e| e == "json")
            && let Some(cached) = read_cached(&path)
        {
            used.extend(cached.images.into_keys());
        }
    }
    let Ok(images) = fs::read_dir(dir.join("images")) else {
        return;
    };
    for entry in images.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !used.contains(&name) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// The event group of `list`, with each notice's period read from its text in `content`.
fn parse(list: &Value, content: &Value) -> Result<Cached> {
    let data = list.get("data").context("no data")?;
    let zone = data.get("timezone").and_then(Value::as_i64).unwrap_or(8);
    let offset = FixedOffset::east_opt(i32::try_from(zone * 3600)?).context("timezone")?;
    let groups = data
        .get("list")
        .and_then(Value::as_array)
        .context("no groups")?;
    let bodies: HashMap<u64, &str> = content
        .pointer("/data/list")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|item| {
            Some((
                item.get("ann_id")?.as_u64()?,
                item.get("content")?.as_str()?,
            ))
        })
        .collect();
    // The running version's update notice is listed from its update until the next.
    let version = groups
        .iter()
        .flat_map(items)
        .find(|item| {
            let name = str_of(item, "subtitle");
            name.contains("\u{7248}\u{672c}\u{66f4}\u{65b0}\u{8bf4}\u{660e}")
                || name.contains("Update Details")
        })
        .and_then(|item| {
            Some((
                list_time(str_of(item, "start_time"), offset)?,
                list_time(str_of(item, "end_time"), offset)?,
            ))
        });
    let mut cached = Cached::default();
    for group in groups {
        if group.get("type_id").and_then(Value::as_i64) != Some(EVENTS_GROUP) {
            continue;
        }
        for item in items(group) {
            let Some(id) = item.get("ann_id").and_then(Value::as_u64) else {
                continue;
            };
            let (Some(shown), Some(hidden)) = (
                list_time(str_of(item, "start_time"), offset),
                list_time(str_of(item, "end_time"), offset),
            ) else {
                continue;
            };
            let body = bodies.get(&id).copied().unwrap_or_default();
            let period = period(&tokens(body), offset);
            let fallback_start = match version {
                // Listed during this version and kept past the next one's first day: the next
                // version's, listed ahead of its update. This version's own are hidden an hour
                // or so after that update.
                Some((from, to)) if (from..to).contains(&shown) && hidden - to > DAY => to,
                Some((from, _)) if from < hidden => from.max(shown),
                _ => shown,
            };
            let (start, end) = match period {
                Some((start, end)) => (start.unwrap_or(fallback_start), end),
                None => (fallback_start, hidden),
            };
            let image = image_of(str_of(item, "banner"));
            if let Some((name, url)) = &image {
                cached.images.insert(name.clone(), url.clone());
            }
            let sections = sections(body, &mut cached.images);
            cached.notices.push(Notice {
                id,
                wish: WISH_TAGS.contains(&str_of(item, "tag_label")),
                name: plain_text(str_of(item, "subtitle")),
                title: plain_text(str_of(item, "title")),
                start,
                end,
                image: image.map(|(name, _)| name),
                sections,
            });
        }
    }
    Ok(cached)
}

fn items(group: &Value) -> impl Iterator<Item = &Value> {
    group
        .get("list")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
}

fn str_of<'a>(item: &'a Value, key: &str) -> &'a str {
    item.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn list_time(text: &str, offset: FixedOffset) -> Option<i64> {
    let time = NaiveDateTime::parse_from_str(text.trim(), "%Y-%m-%d %H:%M:%S").ok()?;
    Some(
        offset
            .from_local_datetime(&time)
            .single()?
            .timestamp_millis(),
    )
}

fn text_time(text: &str, offset: FixedOffset) -> Option<i64> {
    let time = NaiveDateTime::parse_from_str(text.trim(), "%Y/%m/%d %H:%M").ok()?;
    Some(
        offset
            .from_local_datetime(&time)
            .single()?
            .timestamp_millis(),
    )
}

/// A banner URL on the board's image hosts, and the file name it is kept under.
fn image_of(url: &str) -> Option<(String, String)> {
    let parsed = Url::parse(url).ok()?;
    if !allowed_host(&parsed) {
        return None;
    }
    let name = parsed.path_segments()?.next_back()?.to_owned();
    valid_name(&name).then(|| (name, url.to_owned()))
}

fn allowed_host(url: &Url) -> bool {
    url.scheme() == "https"
        && url
            .host_str()
            .is_some_and(|host| host.ends_with(".mihoyo.com") || host.ends_with(".hoyoverse.com"))
}

fn valid_name(name: &str) -> bool {
    !name.starts_with('.')
        && content_type(name).is_some()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

fn content_type(name: &str) -> Option<&'static str> {
    let ext = name.rsplit_once('.')?.1.to_ascii_lowercase();
    match ext.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

/// A piece of a notice's body: text, or what a time tag holds.
#[derive(Debug, PartialEq)]
enum Token {
    Text(String),
    Time(String),
}

/// The body's real tags are dropped; its time tags are written escaped inside it.
fn tokens(html: &str) -> Vec<Token> {
    let text = unescape(&strip_tags(html));
    let mut out = Vec::new();
    let mut rest = text.as_str();
    while let Some(open) = rest.find("<t ") {
        let after = &rest[open..];
        let (Some(body), Some(close)) = (after.find('>'), after.find("</t>")) else {
            break;
        };
        if close < body {
            break;
        }
        out.push(Token::Text(strip_tags(&rest[..open])));
        out.push(Token::Time(after[body + 1..close].trim().to_owned()));
        rest = &after[close + 4..];
    }
    out.push(Token::Text(strip_tags(rest)));
    out
}

/// The first "time ~ time" in the body, or "... ~ time" with the start left to the caller.
fn period(tokens: &[Token], offset: FixedOffset) -> Option<(Option<i64>, i64)> {
    for (i, token) in tokens.iter().enumerate() {
        let Token::Time(end) = token else {
            continue;
        };
        let Some(Token::Text(between)) = i.checked_sub(1).map(|j| &tokens[j]) else {
            continue;
        };
        if !between.trim_end().ends_with('~') {
            continue;
        }
        let Some(end) = text_time(end, offset) else {
            continue;
        };
        let start = match i.checked_sub(2).map(|j| &tokens[j]) {
            Some(Token::Time(start)) if between.trim() == "~" => text_time(start, offset),
            _ => None,
        };
        return Some((start, end));
    }
    None
}

/// Marks a picture's address on a line of its own while the body is turned into text.
const PICTURE: char = '\u{1}';
/// The board's heading marks, as in `\u{3013}Rewards\u{3013}`.
const HEADING: char = '\u{3013}';

/// The body as lines under its headings. Tables are left out: in a wish's
/// notice the table repeats what the page shows of the banner.
fn sections(html: &str, images: &mut HashMap<String, String>) -> Vec<Section> {
    let html = without_tables(html);
    let mut marked = String::with_capacity(html.len());
    let mut rest = html.as_str();
    while let Some(at) = rest.find("<img") {
        marked.push_str(&rest[..at]);
        let tag = &rest[at..];
        let end = tag.find('>').map_or(tag.len(), |i| i + 1);
        if let Some(src) = attribute(&tag[..end], "src") {
            marked.push('\n');
            marked.push(PICTURE);
            marked.push_str(src);
            marked.push('\n');
        }
        rest = &tag[end..];
    }
    marked.push_str(rest);
    for end in ["</p>", "</div>", "</li>", "<br>", "<br/>", "<br />"] {
        marked = marked.replace(end, "\n");
    }
    let text: String = tokens(&marked)
        .into_iter()
        .map(|token| match token {
            Token::Text(text) | Token::Time(text) => text,
        })
        .collect();
    let mut out: Vec<Section> = Vec::new();
    for line in text.lines() {
        let line = line.trim_matches(|c: char| c.is_whitespace() || c == '\u{a0}');
        if line.is_empty() {
            continue;
        }
        if let Some(heading) = line
            .strip_prefix(HEADING)
            .and_then(|l| l.strip_suffix(HEADING))
        {
            out.push(Section {
                heading: heading.trim().to_owned(),
                ..Section::default()
            });
            continue;
        }
        if out.is_empty() {
            out.push(Section::default());
        }
        let Some(section) = out.last_mut() else {
            continue;
        };
        match line.strip_prefix(PICTURE) {
            Some(url) => {
                if let Some((name, url)) = image_of(url) {
                    images.insert(name.clone(), url);
                    section.images.push(name);
                }
            }
            None => section
                .lines
                .push(line.split_whitespace().collect::<Vec<_>>().join(" ")),
        }
    }
    out.retain(|s| !s.lines.is_empty() || !s.images.is_empty());
    out
}

fn without_tables(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(open) = rest.find("<table") {
        out.push_str(&rest[..open]);
        match rest[open..].find("</table>") {
            Some(close) => rest = &rest[open + close + "</table>".len()..],
            None => return out,
        }
    }
    out.push_str(rest);
    out
}

/// A double-quoted attribute of a tag.
fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let start = tag.find(&format!(" {name}=\""))? + name.len() + 3;
    let len = tag[start..].find('"')?;
    Some(&tag[start..start + len])
}

fn strip_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut inside = false;
    for c in html.chars() {
        match c {
            '<' => inside = true,
            '>' if inside => inside = false,
            _ if !inside => out.push(c),
            _ => {}
        }
    }
    out
}

fn unescape(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
}

/// A title without its markup and runs of spaces.
fn plain_text(html: &str) -> String {
    unescape(&strip_tags(html))
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn protocol<R: Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = ctx.app_handle().clone();
    let name = request
        .uri()
        .path()
        .split('/')
        .nth(1)
        .unwrap_or_default()
        .to_owned();
    tauri::async_runtime::spawn(async move {
        responder.respond(serve(&app, &name).await);
    });
}

async fn serve<R: Runtime>(app: &AppHandle<R>, name: &str) -> Response<Vec<u8>> {
    let Some(kind) = valid_name(name).then(|| content_type(name)).flatten() else {
        return status(StatusCode::BAD_REQUEST);
    };
    let Some(dir) = cache_dir(app) else {
        return status(StatusCode::INTERNAL_SERVER_ERROR);
    };
    let path = dir.join("images").join(name);
    if let Ok(bytes) = fs::read(&path) {
        return image(bytes, kind);
    }
    let notices = app.state::<Notices>();
    let Some(url) = notices.images().get(name).cloned() else {
        return status(StatusCode::NOT_FOUND);
    };
    match get(&notices.client, &url, MAX_IMAGE_BYTES).await {
        Ok(bytes) => {
            if let Err(err) = store(&path, &bytes) {
                tracing::warn!(error = %err, "notice image not cached");
            }
            image(bytes, kind)
        }
        Err(err) => {
            tracing::warn!(error = %format!("{err:#}"), "notice image not downloaded");
            status(StatusCode::BAD_GATEWAY)
        }
    }
}

fn image(bytes: Vec<u8>, kind: &'static str) -> Response<Vec<u8>> {
    let mut response = Response::new(bytes);
    let headers = response.headers_mut();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static(kind));
    headers.insert(CACHE_CONTROL, HeaderValue::from_static("max-age=86400"));
    response
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = code;
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn t(time: &str) -> String {
        format!(
            "&lt;t class=&quot;t_lc&quot; contenteditable=&quot;false&quot;&gt;{time}&lt;/t&gt;"
        )
    }

    fn at(text: &str) -> i64 {
        text_time(text, FixedOffset::east_opt(8 * 3600).unwrap()).unwrap()
    }

    fn item(id: u64, tag: &str, subtitle: &str, start: &str, end: &str) -> Value {
        json!({
            "ann_id": id, "tag_label": tag, "subtitle": subtitle,
            "title": format!("<p>{subtitle}</p>  event"), "start_time": start, "end_time": end,
            "banner": format!("https://sdk-webstatic.mihoyo.com/upload/ann/{id}_a.png"),
        })
    }

    #[test]
    fn periods_come_from_the_body_and_the_version_fills_a_start_it_names_only_in_words() {
        let list = json!({ "retcode": 0, "data": { "timezone": 8, "list": [
            { "type_id": 2, "list": [
                item(1, "x", "Version 7.2 Update Details", "2026-11-04 07:00:00", "2026-12-16 06:00:00"),
            ] },
            { "type_id": 1, "list": [
                item(10, "2", "Wish A", "2026-11-19 16:00:00", "2026-12-15 14:59:59"),
                item(11, "x", "B", "2026-11-02 12:00:00", "2026-12-15 14:59:59"),
                item(12, "x", "C", "2026-11-02 12:00:00", "2026-12-16 07:00:00"),
            ] },
        ] } });
        let content = json!({ "retcode": 0, "data": { "list": [
            { "ann_id": 10, "content": format!("<p>Duration</p><td>{} ~ {}</td>", t("2026/11/24 18:00"), t(" 2026/12/15 14:59 ")) },
            { "ann_id": 11, "content": format!("<p>Rewards</p><p>After the Version 7.2 update ~ {}</p>", t("2026/12/15 14:59")) },
            { "ann_id": 12, "content": "<p>Available throughout Version 7.2</p>" },
        ] } });
        let cached = parse(&list, &content).unwrap();
        let notices = &cached.notices;
        assert_eq!(notices.len(), 3);
        assert!(notices[0].wish && !notices[1].wish);
        assert_eq!(
            (notices[0].start, notices[0].end),
            (at("2026/11/24 18:00"), at("2026/12/15 14:59"))
        );
        assert_eq!(
            (notices[1].start, notices[1].end),
            (at("2026/11/04 07:00"), at("2026/12/15 14:59"))
        );
        assert_eq!(
            (notices[2].start, notices[2].end),
            (at("2026/11/04 07:00"), at("2026/12/16 07:00"))
        );
        assert_eq!(notices[0].name, "Wish A");
        assert_eq!(notices[0].title, "Wish A event");
        assert_eq!(notices[0].image.as_deref(), Some("10_a.png"));
        assert_eq!(cached.images.len(), 3);
    }

    #[test]
    fn the_next_versions_notices_listed_before_its_update_start_at_the_update() {
        let list = json!({ "retcode": 0, "data": { "timezone": 8, "list": [
            { "type_id": 2, "list": [
                item(1, "x", "Version 7.2 Update Details", "2026-11-04 07:00:00", "2026-12-16 06:00:00"),
            ] },
            { "type_id": 1, "list": [
                item(20, "2", "Wish D", "2026-12-14 12:00:00", "2027-01-05 17:59:00"),
                item(21, "x", "E", "2026-12-14 12:00:00", "2027-01-27 07:00:00"),
                item(22, "x", "F", "2026-11-20 12:00:00", "2026-12-16 07:00:00"),
            ] },
        ] } });
        let content = json!({ "retcode": 0, "data": { "list": [
            { "ann_id": 20, "content": format!("<p>After the Version 7.3 update ~ {}</p>", t("2027/01/05 17:59")) },
        ] } });
        let notices = parse(&list, &content).unwrap().notices;
        assert_eq!(
            (notices[0].start, notices[0].end),
            (at("2026/12/16 06:00"), at("2027/01/05 17:59"))
        );
        assert_eq!(notices[1].start, at("2026/12/16 06:00"));
        assert_eq!(
            (notices[2].start, notices[2].end),
            (at("2026/11/20 12:00"), at("2026/12/16 07:00"))
        );
    }

    #[test]
    fn bodies_are_kept_by_heading_with_their_pictures_and_without_tables() {
        let mut images = HashMap::new();
        let body = format!(
            "<p>Intro</p><p>\u{3013}Rewards\u{3013}</p><p><img src=\"https://sdk-webstatic.mihoyo.com/upload/ann/r_1.png\" href=\"\"></p>             <p>\u{3013}Duration\u{3013}</p><p>{} ~ {}</p><div class=\"table-wrapper\"><table><tr><td><p>Cell</p></td></tr></table></div>             <p>\u{3013}Eligibility\u{3013}</p><p>Adventure  Rank 20</p><p>and more</p><p>\u{3013}Empty\u{3013}</p>",
            t("2026/11/24 18:00"),
            t("2026/12/15 14:59")
        );
        let s = sections(&body, &mut images);
        let heads: Vec<_> = s.iter().map(|s| s.heading.as_str()).collect();
        assert_eq!(heads, ["", "Rewards", "Duration", "Eligibility"]);
        assert_eq!(s[0].lines, ["Intro"]);
        assert_eq!(s[1].images, ["r_1.png"]);
        assert_eq!(s[2].lines, ["2026/11/24 18:00 ~ 2026/12/15 14:59"]);
        assert_eq!(s[3].lines, ["Adventure Rank 20", "and more"]);
        assert!(images.contains_key("r_1.png"));
    }

    #[test]
    fn only_banners_on_the_boards_hosts_are_kept() {
        assert!(image_of("https://sdk.hoyoverse.com/upload/ann/x_1.jpg").is_some());
        assert!(image_of("http://sdk-webstatic.mihoyo.com/x.png").is_none());
        assert!(image_of("https://example.com/x.png").is_none());
        assert!(image_of("https://sdk-webstatic.mihoyo.com/x.svg").is_none());
        assert!(!valid_name(".png") && !valid_name("a/b.png") && !valid_name("..png"));
    }
}
