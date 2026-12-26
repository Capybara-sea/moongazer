// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The desktop's built-in item names, and decoder replay tests. The running
//! capture service lives in the Core executable.

pub use moongazer_headless::ItemIds;
#[cfg(windows)]
pub mod grant;
pub mod npcap;
use std::sync::OnceLock;

pub fn item_ids() -> Option<&'static ItemIds> {
    static IDS: OnceLock<Option<ItemIds>> = OnceLock::new();
    IDS.get_or_init(|| {
        let pack = pack::Pack::built_in().ok()?;
        Some(ItemIds::from_data(
            &pack.game_data,
            pack.item_names
                .iter()
                .map(|names| (&names.characters, &names.weapons)),
        ))
    })
    .as_ref()
}

#[cfg(test)]
mod anecdotes;
#[cfg(test)]
mod carry;
#[cfg(test)]
mod causes;
#[cfg(test)]
mod collections;
#[cfg(test)]
mod commissions;
#[cfg(test)]
mod decoder;
#[cfg(test)]
mod events;
#[cfg(test)]
mod expeditions;
#[cfg(test)]
mod formulas;
#[cfg(test)]
mod furnishings;
#[allow(dead_code)]
mod pack;
#[cfg(test)]
mod replay;
pub mod settings;
#[cfg(test)]
mod settle;
#[cfg(test)]
mod stall;
#[cfg(test)]
mod takeoff;
#[cfg(test)]
mod worker;

/// Unix milliseconds.
#[cfg(test)]
fn now_ms() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX)
        })
}
