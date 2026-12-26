// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! A click-through WebView over the foreground game. Only the main window computes
//! recommendations. No snapshot, raw OCR text or identifier reaches this view.

pub mod save;

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use account::games::Game;
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use tokio::sync::Notify;

use crate::artifact_screen::Error;
use crate::games::sync;
use crate::win::artifacts;

const LABEL: &str = "enhancement";

#[derive(Clone, Copy, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum OverlayGame {
    #[default]
    Genshin,
    Hsr,
    Zzz,
}

impl OverlayGame {
    fn foreground(self) -> Result<artifacts::Window, Error> {
        match self {
            Self::Genshin => artifacts::foreground(),
            Self::Hsr => artifacts::foreground_process(sync::process(Game::Hsr)),
            Self::Zzz => artifacts::foreground_process(sync::process(Game::Zzz)),
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
struct Marker {
    rects: Vec<[f32; 4]>,
    expires: u64,
}

#[derive(Clone, Deserialize, Serialize)]
struct FarmingDisplay {
    slots: [String; 5],
    total: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct SalvageGroup {
    name: String,
    total: u32,
    discard: u32,
    on_set: u32,
    loose: u32,
}

#[derive(Clone, Deserialize, Serialize)]
struct SalvageDisplay {
    set: Option<SalvageGroup>,
    slot: Option<SalvageGroup>,
}

#[derive(Clone, Deserialize, Serialize)]
struct ArtifactPopup {
    kind: String,
    title: String,
    summary: String,
    detail: String,
    expires: u64,
}

#[derive(Clone, Deserialize, Serialize)]
struct EquippedSlot {
    name: String,
    icon: Option<String>,
    rarity: u8,
    level: String,
    score: String,
    gain: String,
    active: bool,
    highest: bool,
}

#[derive(Clone, Deserialize, Serialize)]
struct Scores {
    current: String,
    expected: String,
    chance: String,
    gain: String,
    reference: String,
}

#[derive(Clone, Deserialize, Serialize)]
struct Selection {
    name: String,
    status: String,
    preview: bool,
    highest: bool,
    #[serde(flatten)]
    scores: Scores,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Card {
    #[serde(default, alias = "target")]
    game: OverlayGame,
    #[serde(skip)]
    valid_until: Option<Instant>,
    marker: Option<Marker>,
    farming: Option<FarmingDisplay>,
    equipped: Option<[EquippedSlot; 5]>,
    selection: Option<Selection>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tracking: Option<Vec<String>>,
    #[serde(default)]
    synced: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    salvage: Option<SalvageDisplay>,
    #[serde(skip_serializing_if = "Option::is_none")]
    popup: Option<ArtifactPopup>,
    #[serde(default, rename = "popupOnly")]
    popup_only: bool,
    #[serde(rename = "discAdvice", skip_serializing_if = "Option::is_none")]
    disc_advice: Option<[String; 2]>,
    #[serde(rename = "rosterFarming", skip_serializing_if = "Option::is_none")]
    roster_farming: Option<String>,
    live: bool,
    matched: bool,
    title: String,
    scope: String,
    headline: String,
    main: String,
    stats: Vec<String>,
    #[serde(flatten)]
    scores: Scores,
    note: String,
}

impl Card {
    fn show_save(&self) -> bool {
        self.game == OverlayGame::Genshin && !self.popup_only
    }
}

static CARD: Mutex<Option<Card>> = Mutex::new(None);
static GENERATION: AtomicU64 = AtomicU64::new(0);
static FRAME_UPDATE: Notify = Notify::const_new();

#[tauri::command]
pub async fn enhancement_frame(window: WebviewWindow, wait_for_change: bool) -> Option<Card> {
    if window.label() != LABEL {
        return None;
    }
    // There is one display window. Notify keeps a permit if a new frame
    // arrives between rendering the previous card and requesting the next.
    if wait_for_change {
        // The WebView also checks the expiry of any marker still on screen.
        let marked = CARD
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .as_ref()
            .is_some_and(|card| card.marker.is_some());
        let wait = Duration::from_millis(if marked { 250 } else { 1000 });
        let _ = tokio::time::timeout(wait, FRAME_UPDATE.notified()).await;
    }
    CARD.lock().unwrap_or_else(|err| err.into_inner()).clone()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Bounds {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

// The card and the outline share the same client-relative coordinate system.
// A game on a second display can have a negative origin.
fn placement((left, top, width, height): (i32, i32, i32, i32)) -> Bounds {
    Bounds {
        x: left,
        y: top,
        width: width as u32,
        height: height as u32,
    }
}

fn position(
    window: &WebviewWindow,
    before: Option<Bounds>,
    next: Option<Bounds>,
) -> tauri::Result<()> {
    if before == next {
        return Ok(());
    }
    if let Some(bounds) = next {
        window.set_position(PhysicalPosition::new(bounds.x, bounds.y))?;
        window.set_size(PhysicalSize::new(bounds.width, bounds.height))?;
        if before.is_none() {
            window.show()?;
        }
    } else {
        window.hide()?;
    }
    Ok(())
}

// A hidden or minimized main WebView throttles its timers. Follow foreground
// changes independently so the card cannot remain above an unrelated app.
async fn follow(window: WebviewWindow, generation: u64) {
    let mut before = None;
    let mut save_before = None;
    loop {
        if GENERATION.load(Ordering::Acquire) != generation {
            return;
        }
        let Some((game, deadline, tracking, show_save)) = CARD
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .as_ref()
            .map(|card| {
                (
                    card.game,
                    card.valid_until,
                    card.tracking.is_some(),
                    card.show_save(),
                )
            })
        else {
            return;
        };
        let next = game
            .foreground()
            .ok()
            .filter(|_| {
                game != OverlayGame::Zzz || deadline.is_some_and(|end| end > Instant::now())
            })
            .map(|window| placement(window.bounds()));
        if game == OverlayGame::Zzz {
            // Do not reshow a previous disc when the game regains focus.
            if next.is_none()
                && let Some(card) = CARD.lock().unwrap_or_else(|err| err.into_inner()).as_mut()
                && card.game == game
                && card.valid_until == deadline
            {
                card.valid_until = None;
            }
        } else if before != next
            && let Some(card) = CARD.lock().unwrap_or_else(|err| err.into_inner()).as_mut()
            && card.game == game
        {
            card.marker = None;
            if card.matched {
                card.note.clear();
            }
            card.matched = false;
            if next.is_none() {
                card.selection = None;
            }
            FRAME_UPDATE.notify_one();
        }
        let button = window.get_webview_window(save::LABEL);
        let save_next = next
            .filter(|_| show_save)
            .map(|game| save::placement(game, tracking));
        if position(&window, before, next).is_err()
            || button
                .as_ref()
                .is_some_and(|b| position(b, save_before, save_next).is_err())
        {
            if let Some(button) = button {
                let _ = button.hide();
            }
            let _ = window.hide();
            *CARD.lock().unwrap_or_else(|err| err.into_inner()) = None;
            return;
        }
        before = next;
        save_before = save_next;
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

fn open(app: &AppHandle, owner: Option<&WebviewWindow>) -> tauri::Result<WebviewWindow> {
    let label = if owner.is_some() { save::LABEL } else { LABEL };
    if let Some(window) = app.get_webview_window(label) {
        return Ok(window);
    }
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("enhancement.html".into()))
        .title("Moongazer")
        .visible(false)
        .focused(false)
        .focusable(false)
        .skip_taskbar(true)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .always_on_top(true)
        .transparent(true)
        .inner_size(400.0, 240.0);
    // Keep the interactive part of the footer above the click-through card.
    if let Some(card) = owner {
        return builder.owner(card)?.build();
    }
    let window = builder.build()?;
    if let Err(error) = window.set_ignore_cursor_events(true) {
        let _ = window.destroy();
        return Err(error);
    }
    Ok(window)
}

#[tauri::command]
pub async fn set_enhancement_overlay(
    app: AppHandle,
    window: WebviewWindow,
    card: Option<Card>,
) -> Result<(), Error> {
    if window.label() != "main" {
        return Err(Error::Blocked);
    }
    if let Some(mut card) = card {
        let overlay = open(&app, None).map_err(|_| Error::Capture)?;
        if card.show_save() {
            open(&app, Some(&overlay)).map_err(|_| Error::Capture)?;
        } else if card.game == OverlayGame::Zzz {
            card.valid_until = Some(Instant::now() + Duration::from_secs(4));
        }
        let previous = CARD
            .lock()
            .unwrap_or_else(|err| err.into_inner())
            .replace(card);
        FRAME_UPDATE.notify_one();
        if previous.is_none() {
            tauri::async_runtime::spawn(follow(overlay, GENERATION.load(Ordering::Acquire)));
        }
    } else {
        GENERATION.fetch_add(1, Ordering::AcqRel);
        *CARD.lock().unwrap_or_else(|err| err.into_inner()) = None;
        FRAME_UPDATE.notify_one();
        for label in [save::LABEL, LABEL] {
            if let Some(overlay) = app.get_webview_window(label) {
                overlay.hide().map_err(|_| Error::Capture)?;
                overlay.destroy().map_err(|_| Error::Capture)?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn salvage_groups_round_trip_independently() {
        let group = serde_json::json!({
            "name": "Sample", "total": 12, "discard": 2, "onSet": 6, "loose": 3,
        });
        let display: SalvageDisplay = serde_json::from_value(serde_json::json!({
            "set": group,
        }))
        .expect("valid set");
        let result = serde_json::to_value(display).expect("serializable counts");
        assert_eq!(result["set"]["onSet"], 6);
        assert!(result["slot"].is_null());
    }

    #[test]
    fn inventory_notice_is_separate_from_the_current_view() {
        let card: Card = serde_json::from_value(serde_json::json!({
            "live": true, "matched": false, "title": "", "scope": "", "headline": "",
            "main": "", "stats": [], "note": "", "salvage": {},
            "current": "", "expected": "", "chance": "", "gain": "", "reference": "",
            "popup": {"kind": "update", "title": "Test", "summary": "", "detail": "", "expires": 42},
        })).expect("valid salvage card");
        assert!(card.show_save());
        let mut notice = card.clone();
        notice.popup_only = true;
        notice.salvage = None;
        assert!(!notice.show_save());
        assert_eq!(
            serde_json::to_value(notice).expect("notification")["popupOnly"],
            true
        );
        let frame = serde_json::to_value(card).expect("serializable card");
        assert_eq!(frame["popup"]["expires"], 42);
        assert!(frame["salvage"].is_object());
    }

    #[test]
    fn farming_display_requires_five_slots_and_a_separate_total() {
        let mut values = serde_json::json!({
            "slots": ["1d", "2d", "3d", "4d", "5d"],
            "total": "6d",
        });
        let display: FarmingDisplay =
            serde_json::from_value(values.clone()).expect("valid display");
        assert_eq!(display.slots.len(), 5);
        assert_eq!(display.total, "6d");
        values["slots"] = serde_json::json!(["1d", "2d"]);
        assert!(serde_json::from_value::<FarmingDisplay>(values).is_err());
    }

    #[test]
    fn frame_keeps_the_equipped_slots_and_both_projections_separate() {
        let slot = serde_json::json!({
            "name": "Sample", "rarity": 5, "level": "+20", "score": "25.0",
            "gain": "+4.0", "active": false, "highest": false,
        });
        let mut values = serde_json::json!({
            "equipped": vec![slot; 5],
            "live": false, "matched": false, "title": "", "scope": "", "headline": "",
            "main": "", "stats": [], "note": "",
            "current": "11", "expected": "26", "chance": "50%", "gain": "+4", "reference": "",
            "selection": {
                "name": "Example", "status": "", "preview": false, "highest": false,
                "current": "10", "expected": "24", "chance": "25%", "gain": "+1", "reference": "",
            },
        });
        let card: Card = serde_json::from_value(values.clone()).expect("valid frame");
        let frame = serde_json::to_value(card).expect("serializable frame");
        assert_eq!(frame["gain"], "+4");
        assert_eq!(frame["selection"]["gain"], "+1");
        assert_eq!(frame["equipped"][4]["score"], "25.0");
        values["equipped"] = serde_json::json!([]);
        assert!(serde_json::from_value::<Card>(values).is_err());
    }

    #[test]
    fn accepts_a_target_alias_for_the_zenless_overlay() {
        let values = serde_json::json!({
            "target": "zzz",
            "discAdvice": ["Upgrade", "Tune"],
            "rosterFarming": "Roster stage",
            "live": false,
            "matched": false,
            "title": "",
            "scope": "",
            "headline": "",
            "main": "",
            "stats": [],
            "current": "",
            "expected": "",
            "chance": "",
            "gain": "",
            "reference": "",
            "note": "",
        });
        let card: Card = serde_json::from_value(values).expect("valid target");
        let frame = serde_json::to_value(card).expect("serializable target");
        assert_eq!(frame["game"], "zzz");
        assert_eq!(frame["discAdvice"][1], "Tune");
        assert_eq!(frame["rosterFarming"], "Roster stage");
    }

    #[test]
    fn uses_the_client_rectangle_on_any_display() {
        for (width, height) in [
            (800, 450),
            (1280, 720),
            (1920, 1080),
            (3840, 2160),
            (3440, 1440),
        ] {
            let bounds = placement((-width, -100, width, height));
            assert_eq!((bounds.x, bounds.y), (-width, -100));
            assert_eq!((bounds.width, bounds.height), (width as u32, height as u32));
        }
    }
}
