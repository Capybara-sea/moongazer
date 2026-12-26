// SPDX-License-Identifier: MIT

use serde_json::Value;
use storage::UgcWish;

pub fn parse_time(text: &str, timezone: i64) -> Option<i64> {
    let (date, time) = text.trim().split_once(' ')?;
    let mut date = date.split('-').map(str::parse::<i64>);
    let mut time = time.split(':').map(str::parse::<i64>);
    let (y, m, d) = (date.next()?.ok()?, date.next()?.ok()?, date.next()?.ok()?);
    let (h, min, s) = (time.next()?.ok()?, time.next()?.ok()?, time.next()?.ok()?);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) || h > 23 || min > 59 || s > 60 {
        return None;
    }
    let seconds = days_from_civil(y, m, d) * 86_400 + h * 3_600 + min * 60 + s - timezone * 3_600;
    Some(seconds * 1000)
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn timezone(uid: u64) -> i64 {
    // The leading digit of a nine-digit UID, or the two of a ten-digit one.
    match uid / 100_000_000 {
        6 => -5,
        7 => 1,
        _ => 8,
    }
}

/// A Miliastra Wonderland record, or `None` without a field UIGF requires.
/// The game's history leaves `item_type` and `rank_type` empty: the rank is
/// then 0, not known.
pub fn ugc_record(value: &Value, timezone: i64) -> Option<UgcWish> {
    let field = |name: &str| value.get(name).and_then(text_of);
    let digits = |name: &str| {
        field(name).filter(|text| !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit()))
    };
    Some(UgcWish {
        id: field("id")?.parse().ok()?,
        schedule_id: digits("schedule_id")?,
        op_gacha_type: field("op_gacha_type")?.parse().ok()?,
        item_id: digits("item_id")?,
        item_name: field("item_name")?,
        item_type: field("item_type")?,
        rank: match field("rank_type")?.as_str() {
            "" => 0,
            rank => rank.parse().ok()?,
        },
        time: parse_time(&field("time")?, timezone)?,
        // Not in UIGF; Starward writes it, as the game's history gives it.
        is_up: field("is_up").and_then(|text| match text.as_str() {
            "0" => Some(false),
            "1" => Some(true),
            _ => None,
        }),
    })
}

fn text_of(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}
