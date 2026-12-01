// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! Selects the game records from the JSON columns. The stored shapes are
//! independent of Snap Hutao's app state and omit its URLs and other UI data.

use chrono::DateTime;
use serde_json::{Map, Value, json};

use super::Kind;

type Fields = Map<String, Value>;

pub(super) fn project(kind: Kind, input: &Value) -> Option<Fields> {
    let fields = match kind {
        Kind::Abyss => abyss(input),
        Kind::Theater => theater(input),
        Kind::Stygian => stygian(input),
        _ => return None,
    };
    (!fields.is_empty()).then_some(fields)
}

pub(super) fn unix_seconds(value: &Value) -> Option<i64> {
    let seconds = value.as_i64().or_else(|| value.as_str()?.parse().ok())?;
    (seconds > 0)
        .then(|| DateTime::from_timestamp(seconds, 0))?
        .map(|at| at.timestamp_millis())
}

fn fields(input: &Value, names: &[&str]) -> Fields {
    names
        .iter()
        .filter_map(|&name| {
            let value = input.get(name)?;
            (value.is_number() || value.is_boolean() || value.is_string())
                .then(|| (name.to_owned(), value.clone()))
        })
        .collect()
}

fn child(out: &mut Fields, input: &Value, name: &str, select: impl FnOnce(&Value) -> Fields) {
    if let Some(raw) = input.get(name).filter(|raw| raw.is_object()) {
        let value = select(raw);
        if !value.is_empty() {
            out.insert(name.to_owned(), Value::Object(value));
        }
    }
}

fn children(out: &mut Fields, input: &Value, name: &str, select: impl Fn(&Value) -> Fields) {
    if let Some(raw) = input.get(name).and_then(Value::as_array) {
        let selected: Vec<Value> = raw
            .iter()
            .filter_map(|value| {
                let fields = select(value);
                (!fields.is_empty()).then_some(Value::Object(fields))
            })
            .collect();
        if !selected.is_empty() {
            out.insert(name.to_owned(), Value::Array(selected));
        }
    }
}

fn timestamp(out: &mut Fields, input: &Value, from: &str, to: &str) {
    if let Some(at) = input.get(from).and_then(unix_seconds) {
        out.insert(to.to_owned(), json!(at));
    }
}

fn avatar(raw: &Value) -> Fields {
    fields(
        raw,
        &[
            "id",
            "avatar_id",
            "avatar_type",
            "name",
            "level",
            "rarity",
            "rank",
            "element",
        ],
    )
}

fn abyss(input: &Value) -> Fields {
    let mut out = fields(
        input,
        &[
            "max_floor",
            "total_star",
            "total_battle_times",
            "total_win_times",
            "is_unlock",
        ],
    );
    children(&mut out, input, "floors", |raw| {
        let mut floor = fields(raw, &["index", "star", "max_star", "is_unlock"]);
        timestamp(&mut floor, raw, "settle_time", "at");
        children(&mut floor, raw, "levels", |raw| {
            let mut level = fields(raw, &["index", "star", "max_star"]);
            children(&mut level, raw, "battles", |raw| {
                let mut battle = fields(raw, &["index"]);
                timestamp(&mut battle, raw, "timestamp", "at");
                children(&mut battle, raw, "avatars", avatar);
                battle
            });
            level
        });
        floor
    });
    out
}

fn theater(input: &Value) -> Fields {
    let mut out = fields(input, &["has_data", "has_detail_data"]);
    child(&mut out, input, "stat", |raw| {
        let mut stat = fields(
            raw,
            &[
                "difficulty_id",
                "max_round_id",
                "medal_num",
                "heraldry",
                "tarot_finished_cnt",
            ],
        );
        if let Some(values) = raw.get("get_medal_round_list").and_then(Value::as_array) {
            stat.insert(
                "get_medal_round_list".to_owned(),
                json!(values.iter().filter_map(Value::as_u64).collect::<Vec<_>>()),
            );
        }
        stat
    });
    if let Some(detail) = input.get("detail") {
        children(&mut out, detail, "rounds_data", |raw| {
            let mut round = fields(
                raw,
                &["round_id", "is_get_medal", "is_tarot", "tarot_serial_no"],
            );
            timestamp(&mut round, raw, "finish_time", "at");
            children(&mut round, raw, "avatars", avatar);
            round
        });
    }
    out
}

fn stygian(input: &Value) -> Fields {
    let mut out = Fields::new();
    for mode in ["single", "mp"] {
        child(&mut out, input, mode, |raw| {
            let mut mode = fields(raw, &["has_data"]);
            child(&mut mode, raw, "best", |value| {
                fields(value, &["difficulty", "second"])
            });
            children(&mut mode, raw, "challenge", |raw| {
                let mut challenge = fields(raw, &["name", "second"]);
                children(&mut challenge, raw, "teams", avatar);
                challenge
            });
            mode
        });
    }
    out
}
