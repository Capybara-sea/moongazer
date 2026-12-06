// SPDX-License-Identifier: MIT

use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Write};

use account::delta;
use moongazer_ipc::api::Reply;
use serde::Serialize;
use serde_json::{Value, json};

#[derive(Serialize)]
pub(super) struct Comparison {
    uid: u64,
    before_id: i64,
    after_id: i64,
    before_timestamp: Option<i64>,
    after_timestamp: Option<i64>,
    sections: BTreeMap<String, SectionDiff>,
}

#[derive(Serialize)]
struct SectionDiff {
    coverage: &'static str,
    changes: Vec<Change>,
}

#[derive(Serialize)]
struct Change {
    path: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    before: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    after: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    delta: Option<i128>,
}

pub(super) fn compare(
    before_id: i64,
    after_id: i64,
    before: Value,
    after: Value,
) -> Result<Comparison, Reply> {
    let (Some(old), Some(new)) = (before.as_object(), after.as_object()) else {
        return Err(Reply::code("invalid_response"));
    };
    let uid = |value: &Value| value["gi_player"]["uid"].as_u64();
    let (Some(old_uid), Some(new_uid)) = (uid(&before), uid(&after)) else {
        return Err(Reply::code("snapshot_uid_unknown"));
    };
    if old_uid != new_uid {
        return Err(Reply::code("uid_mismatch"));
    }

    let partial = [&before, &after]
        .iter()
        .any(|value| value["headless_partial"].as_bool() == Some(true));
    let mut sections = BTreeMap::new();
    let mut comparable_old = serde_json::Map::new();
    let mut comparable_new = serde_json::Map::new();
    let names: BTreeSet<&str> = old
        .keys()
        .chain(new.keys())
        .map(String::as_str)
        .chain(["materials", "characters", "weapons", "artifacts"])
        .collect();
    for name in names {
        if matches!(
            name,
            "timestamp" | "format" | "version" | "source" | "leyline" | "headless_partial"
        ) {
            continue;
        }
        let observed = |value: &Value| !value.is_null();
        let coverage = match (
            old.get(name).filter(|v| observed(v)),
            new.get(name).filter(|v| observed(v)),
        ) {
            (Some(old), Some(new)) => {
                comparable_old.insert(name.to_owned(), old.clone());
                comparable_new.insert(name.to_owned(), new.clone());
                if partial { "partial" } else { "present" }
            }
            _ => "unobserved",
        };
        sections.insert(
            name.to_owned(),
            SectionDiff {
                coverage,
                changes: Vec::new(),
            },
        );
    }

    for change in delta::diff(
        &Value::Object(comparable_old),
        &Value::Object(comparable_new),
    ) {
        let Some((section, path)) = change.path.split_first() else {
            continue;
        };
        let (mut old, mut new) = (change.before, change.after);
        if partial && (old.is_none() || new.is_none() || path.is_empty()) {
            continue;
        }
        let amount = if section == "materials" && path.len() == 1 {
            if !partial {
                // Inventories omit zero counts. Currencies may be unavailable independently.
                if !matches!(path[0].as_str(), "Mora" | "Primogem") {
                    old.get_or_insert(json!(0));
                    new.get_or_insert(json!(0));
                }
            }
            count_delta(old.as_ref(), new.as_ref())
        } else {
            None
        };
        if amount == Some(0) {
            continue;
        }
        sections.get_mut(section).unwrap().changes.push(Change {
            path: path.to_vec(),
            label: change.key,
            before: old,
            after: new,
            delta: amount,
        });
    }

    Ok(Comparison {
        uid: old_uid,
        before_id,
        after_id,
        before_timestamp: before["timestamp"].as_i64(),
        after_timestamp: after["timestamp"].as_i64(),
        sections,
    })
}

fn count_delta(old: Option<&Value>, new: Option<&Value>) -> Option<i128> {
    Some(i128::from(new?.as_u64()?) - i128::from(old?.as_u64()?))
}

fn display(value: Option<&Value>) -> String {
    match value {
        None => "-".to_owned(),
        Some(Value::Array(items)) => format!("[{} items]", items.len()),
        Some(value) => value.to_string(),
    }
}

impl Comparison {
    pub(super) fn write_text(&self, mut output: impl Write) -> io::Result<()> {
        writeln!(
            output,
            "Snapshot #{} -> #{} (UID {})",
            self.before_id, self.after_id, self.uid
        )?;
        for (name, section) in &self.sections {
            if section.coverage == "present" && section.changes.is_empty() {
                continue;
            }
            writeln!(
                output,
                "\n[{name}] {} ({})",
                section.changes.len(),
                section.coverage
            )?;
            for change in &section.changes {
                let field = if change.path.is_empty() {
                    "(whole section)".to_owned()
                } else {
                    change.path.join(".")
                };
                let label = change.label.as_deref().unwrap_or("");
                let amount = change
                    .delta
                    .map_or_else(String::new, |delta| format!(" ({delta:+})"));
                writeln!(
                    output,
                    "{field}\t{}\t->\t{}{}{label_suffix}",
                    display(change.before.as_ref()),
                    display(change.after.as_ref()),
                    amount,
                    label_suffix = if label.is_empty() {
                        String::new()
                    } else {
                        format!(" [{label}]")
                    },
                )?;
            }
        }
        output.flush()
    }
}
