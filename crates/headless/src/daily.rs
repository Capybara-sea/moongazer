// SPDX-License-Identifier: MIT

use std::collections::{BTreeMap, BTreeSet};

use account::delta::{self, Change};
use anyhow::Result;
use chrono::{Days, FixedOffset, NaiveDate, TimeZone};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use storage::SnapshotPoint;

use crate::api::{Reply, valid_uid};
use crate::desktop::Host;

#[derive(Default, Deserialize, Serialize)]
struct Activity {
    increased: f64,
    decreased: f64,
    added: u64,
    removed: u64,
    changed: u64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    artifact_details: Vec<ArtifactDetail>,
}

#[derive(Deserialize, Serialize)]
struct ArtifactDetail {
    #[serde(skip_serializing_if = "Option::is_none")]
    before: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    after: Option<Value>,
}

#[derive(Deserialize, Serialize)]
struct Row {
    path: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    label: Option<String>,
    #[serde(flatten)]
    activity: Activity,
}

fn bounds(day: &str) -> Option<(i64, i64)> {
    if day.len() != 10 {
        return None;
    }
    let day = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
    let next = day.checked_add_days(Days::new(1))?;
    let zone = FixedOffset::east_opt(8 * 3600)?;
    let at_four = |date: NaiveDate| {
        zone.from_local_datetime(&date.and_hms_opt(4, 0, 0)?)
            .single()
            .map(|time| time.timestamp_millis())
    };
    Some((at_four(day)?, at_four(next)?))
}

fn read_snapshot(host: &Host, point: SnapshotPoint) -> Option<Value> {
    match host.export(point.id) {
        Ok(value) => value,
        Err(error) => {
            tracing::warn!(%error, id = point.id, "could not read daily snapshot observation");
            None
        }
    }
}

fn consecutive_batch(
    host: &Host,
    prior: SnapshotPoint,
    point: SnapshotPoint,
) -> Result<Option<Vec<Change>>> {
    let Some(batch) = point.batch.filter(|_| prior.session == point.session) else {
        return Ok(None);
    };
    host.batch_changes(batch)?
        .map(|bytes| serde_json::from_slice(&bytes).map_err(Into::into))
        .transpose()
}

type Totals = BTreeMap<String, BTreeMap<Vec<String>, (Option<String>, Activity)>>;

fn metadata(name: &str) -> bool {
    matches!(
        name,
        "timestamp" | "format" | "version" | "source" | "leyline" | "headless_partial"
    )
}

fn hidden_path(section: &str, path: &[String]) -> bool {
    matches!(
        (section, path.first().map(String::as_str)),
        ("gi_tasks", Some("respawns")) | ("gi_collections", Some("defeats"))
    )
}

fn progress_section(section: &str) -> bool {
    matches!(section, "gi_anecdotes" | "gi_achievements")
}

fn progress_ids(document: &Value, section: &str) -> Option<BTreeSet<u64>> {
    if section == "gi_achievements" {
        return document[section]
            .as_array()?
            .iter()
            .map(Value::as_u64)
            .collect();
    }
    let book = document[section].as_object()?;
    let Some(entries) = book.get("anecdotes") else {
        return Some(BTreeSet::new());
    };
    Some(
        entries
            .as_object()?
            .iter()
            .filter_map(|(id, entry)| {
                // Same recorded criterion as the desktop's Travel Accounts page.
                let recorded = entry["state"].as_u64() == Some(3)
                    || entry["finishCount"].as_u64().is_some_and(|count| count > 0);
                recorded.then(|| id.parse().ok()).flatten()
            })
            .collect(),
    )
}

fn record_progress(totals: &mut Totals, section: &str, before: BTreeSet<u64>, next: &Value) {
    let Some(after) = progress_ids(next, section) else {
        return;
    };
    for id in after.difference(&before) {
        let (_, row) = totals
            .entry(section.to_owned())
            .or_default()
            .entry(vec![id.to_string()])
            .or_default();
        row.added += 1;
    }
    if section == "gi_achievements" {
        for id in before.difference(&after) {
            let (_, row) = totals
                .entry(section.to_owned())
                .or_default()
                .entry(vec![id.to_string()])
                .or_default();
            row.removed += 1;
        }
    }
}

// This records directional movements before aggregating any later changes.
fn record(totals: &mut Totals, change: Change, partial: bool) {
    let Some((section, path)) = change.path.split_first() else {
        return;
    };
    if progress_section(section) || section == "artifacts" || hidden_path(section, path) {
        return;
    }
    let mut path = path.to_vec();
    let (before, after) = (change.before.as_ref(), change.after.as_ref());
    if partial && (before.is_none() || after.is_none() || path.is_empty()) {
        return;
    }
    let item = match (before, after) {
        (None, Some(item)) | (Some(item), None) => Some(item),
        _ => None,
    };
    let mut label = change.key;
    if let Some(item) = item
        && path.len() == 1
    {
        match section.as_str() {
            "weapons" => {
                if let Some(key) = item["key"].as_str() {
                    path = vec![key.to_owned()];
                }
            }
            _ => {}
        }
    }

    let amount = |value: Option<&Value>| {
        if value.is_none()
            && section == "materials"
            && path.len() == 1
            && !matches!(path[0].as_str(), "Mora" | "Primogem")
        {
            return Some(0.0);
        }
        value.and_then(Value::as_f64)
    };
    let movement = amount(before).zip(amount(after)).map(|(a, b)| b - a);
    if movement == Some(0.0) {
        return;
    }
    let (stored_label, row) = totals
        .entry(section.clone())
        .or_default()
        .entry(path)
        .or_default();
    if stored_label.is_none() {
        *stored_label = label.take();
    }
    if let Some(amount) = movement {
        row.increased += amount.max(0.0);
        row.decreased += (-amount).max(0.0);
    } else {
        match (before, after) {
            (None, Some(_)) => row.added += 1,
            (Some(_), None) => row.removed += 1,
            _ => row.changed += 1,
        }
    }
}

fn observed_section<'a>(value: &'a Value, name: &str) -> Option<&'a Value> {
    value.get(name).filter(|v| {
        if name == "artifacts" {
            v.is_array()
        } else {
            !v.is_null()
        }
    })
}

fn low_rarity(artifact: &Value) -> bool {
    matches!(artifact["rarity"].as_u64(), Some(1..=3))
}

fn artifact_guid(value: &Value) -> Option<&str> {
    value["gi_guid"].as_str().filter(|id| !id.is_empty())
}

fn artifact_index(items: &[Value], use_guid: bool) -> BTreeMap<String, Vec<&Value>> {
    let mut index = BTreeMap::<String, Vec<&Value>>::new();
    for item in items.iter().filter(|item| item.is_object()) {
        let key = if use_guid {
            artifact_guid(item).unwrap().to_owned()
        } else {
            let mut fields = item.as_object().unwrap().clone();
            fields.remove("gi_guid");
            Value::Object(fields).to_string()
        };
        index.entry(key).or_default().push(item);
    }
    index
}

fn record_artifacts(totals: &mut Totals, before: &Value, after: &Value, partial: bool, full: bool) {
    let (Some(old), Some(new)) = (before.as_array(), after.as_array()) else {
        return;
    };
    if old == new {
        return;
    }
    // Exports without GUIDs can still be compared as inventories of identical pieces.
    let use_guid = [old, new].into_iter().all(|items| {
        let mut seen = BTreeSet::new();
        items
            .iter()
            .all(|item| artifact_guid(item).is_some_and(|id| seen.insert(id)))
    });
    let old = artifact_index(old, use_guid);
    let new = artifact_index(new, use_guid);
    for id in old
        .keys()
        .chain(new.keys().filter(|id| !old.contains_key(*id)))
    {
        let held = old.get(id).map_or(&[][..], Vec::as_slice);
        let updated = new.get(id).map_or(&[][..], Vec::as_slice);
        for i in 0..held.len().max(updated.len()) {
            let (before, after) = (held.get(i).copied(), updated.get(i).copied());
            if (if use_guid {
                before == after
            } else {
                before.is_some() && after.is_some()
            }) || (partial && (before.is_none() || after.is_none()))
            {
                continue;
            }
            let Some(item) = after.or(before) else {
                continue;
            };
            if !full && low_rarity(item) {
                continue;
            }
            let (Some(set), Some(slot), Some(rarity)) = (
                item["setKey"].as_str(),
                item["slotKey"].as_str(),
                item["rarity"].as_u64(),
            ) else {
                continue;
            };
            let (_, row) = totals
                .entry("artifacts".into())
                .or_default()
                .entry(vec![set.into(), slot.into(), rarity.to_string()])
                .or_default();
            match (before, after) {
                (None, Some(_)) => row.added += 1,
                (Some(_), None) => row.removed += 1,
                _ => row.changed += 1,
            }
            row.artifact_details.push(ArtifactDetail {
                before: before.cloned(),
                after: after.cloned(),
            });
        }
    }
}

struct Coverage {
    partial: bool,
    observed: BTreeSet<String>,
    missing: BTreeSet<String>,
}

impl Coverage {
    fn of(value: &Value) -> Self {
        let mut coverage = Self {
            partial: value["headless_partial"] == true,
            observed: BTreeSet::new(),
            missing: ["materials", "characters", "weapons", "artifacts"]
                .into_iter()
                .map(str::to_owned)
                .collect(),
        };
        if let Some(fields) = value.as_object() {
            for name in fields.keys().filter(|name| !metadata(name)) {
                if observed_section(value, name).is_some() {
                    coverage.missing.remove(name);
                    coverage.observed.insert(name.clone());
                } else {
                    coverage.missing.insert(name.clone());
                }
            }
        }
        coverage
    }
}

fn missing_sections(old: &Coverage, new: &Coverage, unobserved: &mut BTreeSet<String>) -> bool {
    let mut missing = old
        .missing
        .iter()
        .chain(&new.missing)
        .chain(old.observed.symmetric_difference(&new.observed))
        .peekable();
    let incomplete = missing.peek().is_some();
    unobserved.extend(missing.cloned());
    incomplete
}

fn accumulate_batch(
    totals: &mut Totals,
    unobserved: &mut BTreeSet<String>,
    old: &Coverage,
    updated: &Value,
    changes: Vec<Change>,
    progress: Vec<(&str, BTreeSet<u64>)>,
    old_artifacts: Option<Value>,
    full: bool,
) -> bool {
    let new = Coverage::of(updated);
    let partial = old.partial || new.partial;
    let missing = missing_sections(old, &new, unobserved);
    if !partial {
        for (section, ids) in progress {
            record_progress(totals, section, ids, updated);
        }
    }
    if let Some(old_artifacts) = old_artifacts {
        record_artifacts(totals, &old_artifacts, &updated["artifacts"], partial, full);
    }
    for change in changes {
        let Some(section) = change.path.first() else {
            continue;
        };
        if !old.observed.contains(section) || !new.observed.contains(section) {
            continue;
        }
        record(totals, change, partial);
    }
    partial || missing
}

fn accumulate_snapshots(
    totals: &mut Totals,
    unobserved: &mut BTreeSet<String>,
    old: &Value,
    new: &Value,
    full: bool,
) -> bool {
    let before = Coverage::of(old);
    let after = Coverage::of(new);
    let partial = before.partial || after.partial;
    let missing = missing_sections(&before, &after, unobserved);
    record_artifacts(totals, &old["artifacts"], &new["artifacts"], partial, full);
    if !partial {
        for section in ["gi_anecdotes", "gi_achievements"] {
            if old[section] != new[section]
                && let Some(ids) = progress_ids(old, section)
            {
                record_progress(totals, section, ids, new);
            }
        }
    }
    let project = |value: &Value| -> Value {
        Value::Object(
            before
                .observed
                .intersection(&after.observed)
                .filter(|name| !progress_section(name) && name.as_str() != "artifacts")
                .map(|name| (name.clone(), value[name].clone()))
                .collect(),
        )
    };
    for change in delta::diff(&project(old), &project(new)) {
        record(totals, change, partial);
    }
    partial || missing
}

#[derive(Default, Deserialize, Serialize)]
struct PairSummary {
    #[serde(default)]
    semantic_progress: bool,
    #[serde(default)]
    artifact_details: bool,
    incomplete: bool,
    unobserved: BTreeSet<String>,
    sections: BTreeMap<String, Vec<Row>>,
}

fn rows(totals: Totals) -> BTreeMap<String, Vec<Row>> {
    totals
        .into_iter()
        .map(|(section, entries)| {
            let rows = entries.into_iter().map(|(path, (label, activity))| Row {
                path,
                label,
                activity,
            });
            (section, rows.collect())
        })
        .collect()
}

impl PairSummary {
    fn measure(compute: impl FnOnce(&mut Totals, &mut BTreeSet<String>) -> bool) -> Self {
        let mut totals = Totals::new();
        let mut unobserved = BTreeSet::new();
        let incomplete = compute(&mut totals, &mut unobserved);
        Self {
            semantic_progress: true,
            artifact_details: true,
            incomplete,
            unobserved,
            sections: rows(totals),
        }
    }

    fn apply(self, totals: &mut Totals, unobserved: &mut BTreeSet<String>) -> bool {
        unobserved.extend(self.unobserved);
        for (section, mut rows) in self.sections {
            if !self.semantic_progress && progress_section(&section) {
                continue;
            }
            rows.retain(|row| !hidden_path(&section, &row.path));
            if rows.is_empty() {
                continue;
            }
            let entries = totals.entry(section).or_default();
            for row in rows {
                let (label, activity) = entries.entry(row.path).or_default();
                if label.is_none() {
                    *label = row.label;
                }
                activity.increased += row.activity.increased;
                activity.decreased += row.activity.decreased;
                activity.added += row.activity.added;
                activity.removed += row.activity.removed;
                activity.changed += row.activity.changed;
                activity
                    .artifact_details
                    .extend(row.activity.artifact_details);
            }
        }
        self.incomplete
    }
}

fn cached_pair(
    host: &Host,
    before: SnapshotPoint,
    after: SnapshotPoint,
    full: bool,
) -> Option<PairSummary> {
    let data = host.db().daily_pair(before.id, after.id, full).ok()??;
    let summary: PairSummary = serde_json::from_slice(&data).ok()?;
    let needs_progress = summary.sections.contains_key("gi_achievements")
        || summary.sections.get("gi_anecdotes").is_some_and(|rows| {
            rows.iter()
                .any(|row| row.path.first().is_none_or(|key| key == "anecdotes"))
        });
    ((summary.semantic_progress || !needs_progress)
        && (summary.artifact_details || !summary.sections.contains_key("artifacts")))
    .then_some(summary)
}

fn save_pair(
    host: &Host,
    before: SnapshotPoint,
    after: SnapshotPoint,
    full: bool,
    value: &PairSummary,
) {
    let saved = serde_json::to_vec(value)
        .map_err(anyhow::Error::from)
        .and_then(|data| host.db().save_daily_pair(before.id, after.id, full, &data));
    if let Err(error) = saved {
        tracing::debug!(%error, "could not cache a daily snapshot comparison");
    }
}

pub(crate) fn prime_saved(host: &Host, uid: u64, result: &Value) {
    if result["duplicate"] == false
        && let (Some(id), Some(at)) = (
            result["snapshot_id"].as_i64(),
            result["observed_at"].as_i64(),
        )
    {
        prime_snapshot(host, uid, id, at, None);
    }
}

pub(crate) fn prime_snapshot(host: &Host, uid: u64, id: i64, at: i64, document: Option<&Value>) {
    let Ok(points) = host.snapshot_points(uid, at, at.saturating_add(1)) else {
        return;
    };
    let Some(index) = points.iter().position(|point| point.id == id) else {
        return;
    };
    let Some(index_before) = index.checked_sub(1) else {
        return;
    };
    let (before, after) = (points[index_before], points[index]);
    let needs = [false, true].map(|full| cached_pair(host, before, after, full).is_none());
    if !needs[0] && !needs[1] {
        return;
    }
    let Some(old) = read_snapshot(host, before) else {
        return;
    };
    let loaded;
    let new = match document {
        Some(value) => value,
        None => {
            loaded = read_snapshot(host, after);
            let Some(value) = &loaded else {
                return;
            };
            value
        }
    };
    for (full, needed) in [false, true].into_iter().zip(needs) {
        if needed {
            let summary = PairSummary::measure(|totals, unobserved| {
                accumulate_snapshots(totals, unobserved, &old, new, full)
            });
            save_pair(host, before, after, full, &summary);
        }
    }
}

pub(crate) fn days(host: &Host, uid: u64, from: &str, to: &str) -> Reply {
    if !valid_uid(uid) {
        return Reply::code("invalid_uid");
    }
    let (Some((start, _)), Some((end, _))) = (bounds(from), bounds(to)) else {
        return Reply::code("invalid_day");
    };
    if end <= start || end - start > 32 * 86_400_000 {
        return Reply::code("invalid_day_range");
    }
    match host.snapshot_points(uid, start, end) {
        Ok(points) => {
            let dates: BTreeSet<_> = points
                .into_iter()
                .filter(|point| point.at >= start)
                .filter_map(|point| {
                    let at = storage::game_day_start(point.at) + 8 * 3_600_000;
                    chrono::DateTime::from_timestamp_millis(at)
                        .map(|date| date.format("%Y-%m-%d").to_string())
                })
                .collect();
            Reply::new("ok", json!(dates))
        }
        Err(error) => {
            tracing::warn!(%error, "could not list game days");
            Reply::code("storage_error")
        }
    }
}

pub(crate) fn query(host: &Host, uid: u64, day: &str, full: bool) -> Reply {
    if !valid_uid(uid) {
        return Reply::code("invalid_uid");
    }
    let Some((start, end)) = bounds(day) else {
        return Reply::code("invalid_day");
    };
    match summarize(host, uid, day, start, end, full) {
        Ok(data) => Reply::new("ok", data),
        Err(error) => {
            tracing::warn!(%error, "daily snapshot query failed");
            Reply::code("storage_error")
        }
    }
}

fn selected_fields(value: &Value, keys: &[&str]) -> Value {
    let Some(fields) = value.as_object() else {
        return Value::Null;
    };
    Value::Object(
        keys.iter()
            .filter_map(|&key| Some((key.to_owned(), fields.get(key)?.clone())))
            .collect(),
    )
}

pub(crate) fn state(host: &Host, uid: u64, day: &str) -> Reply {
    if !valid_uid(uid) {
        return Reply::code("invalid_uid");
    }
    let Some((start, end)) = bounds(day) else {
        return Reply::code("invalid_day");
    };
    let points = match host.snapshot_points(uid, start, end) {
        Ok(points) => points,
        Err(error) => {
            tracing::warn!(%error, "could not list game-day observations");
            return Reply::code("storage_error");
        }
    };
    let mut unreadable_newer = 0;
    for point in points
        .into_iter()
        .rev()
        .take_while(|point| point.at >= start)
    {
        let Some(doc) = read_snapshot(host, point) else {
            unreadable_newer += 1;
            continue;
        };
        let tasks = &doc["gi_tasks"];
        let endgame = &doc["gi_endgame"];
        return Reply::new(
            "ok",
            json!({
                "uid": uid, "day": day, "timezone": "UTC+08:00", "from": start, "to_exclusive": end,
                "snapshot_id": point.id, "observed_at": point.at, "unreadable_newer": unreadable_newer,
                "partial": doc["headless_partial"] == true,
                "account": selected_fields(&doc["gi_player"], &["uid", "nickname", "ar", "wl", "birthday", "signature", "resin"]),
                "tasks": selected_fields(tasks, &["commissions", "resin", "resinSpent", "expeditions", "realm", "weeklyBosses", "transformer", "welkin"]),
                "challenges": {
                    "abyss": tasks["abyss"],
                    "theater": endgame["theater"],
                    "stygian": endgame["stygian"],
                },
                "exploration": selected_fields(&doc["gi_exploration"], &["explore", "statues", "offerings", "reputation"]),
            }),
        );
    }
    Reply::new(
        "snapshot_missing",
        json!({
            "uid": uid, "day": day, "from": start, "to_exclusive": end,
            "unreadable": unreadable_newer,
        }),
    )
}

fn summarize(host: &Host, uid: u64, day: &str, start: i64, end: i64, full: bool) -> Result<Value> {
    let points = host.snapshot_points(uid, start, end)?;
    let mut totals = Totals::new();
    let mut unobserved = BTreeSet::new();
    let mut previous: Option<(SnapshotPoint, Option<Value>)> = None;
    let mut baseline_at = None;
    let mut observations = 0;
    let mut compared_pairs = 0;
    let mut incomplete_pairs = 0;
    let mut unreadable = 0;
    for point in points {
        let in_day = point.at >= start;
        observations += u64::from(in_day);
        if let Some((prior, raw)) = &mut previous {
            if let Some(summary) = cached_pair(host, *prior, point, full) {
                if prior.at < start {
                    baseline_at = Some(prior.at);
                }
                compared_pairs += 1;
                incomplete_pairs += u64::from(summary.apply(&mut totals, &mut unobserved));
                *prior = point;
                *raw = None;
                continue;
            }
            if raw.is_none() {
                *raw = read_snapshot(host, *prior);
                if raw.is_none() {
                    unreadable += 1;
                } else if prior.at < start {
                    baseline_at = Some(prior.at);
                }
            }
            if let Some(value) = raw {
                match consecutive_batch(host, *prior, point) {
                    Ok(Some(changes)) => {
                        let before = Coverage::of(value);
                        let old_artifacts = changes
                            .iter()
                            .any(|change| change.path.first().is_some_and(|key| key == "artifacts"))
                            .then(|| value["artifacts"].clone());
                        let progress = ["gi_anecdotes", "gi_achievements"]
                            .into_iter()
                            .filter(|section| {
                                changes.iter().any(|change| {
                                    change
                                        .path
                                        .first()
                                        .is_some_and(|key| key.as_str() == *section)
                                })
                            })
                            .filter_map(|section| Some((section, progress_ids(value, section)?)))
                            .collect();
                        if delta::apply(value, &changes).is_ok() {
                            let summary = PairSummary::measure(|totals, unobserved| {
                                accumulate_batch(
                                    totals,
                                    unobserved,
                                    &before,
                                    value,
                                    changes,
                                    progress,
                                    old_artifacts,
                                    full,
                                )
                            });
                            save_pair(host, *prior, point, full, &summary);
                            compared_pairs += 1;
                            incomplete_pairs +=
                                u64::from(summary.apply(&mut totals, &mut unobserved));
                            *prior = point;
                            continue;
                        }
                        // A failed application can leave the document half changed.
                        *raw = read_snapshot(host, *prior);
                        if raw.is_none() {
                            unreadable += 1;
                        }
                    }
                    Ok(_) => {}
                    Err(error) => {
                        tracing::warn!(%error, id = point.id, "could not read daily batch")
                    }
                }
            }
        } else if !in_day {
            // The baseline's document is needed only for an uncached pair.
            previous = Some((point, None));
            continue;
        }
        let Some(value) = read_snapshot(host, point) else {
            unreadable += 1;
            previous = None;
            continue;
        };
        if let Some((prior, Some(before))) = &previous {
            let summary = PairSummary::measure(|totals, unobserved| {
                accumulate_snapshots(totals, unobserved, before, &value, full)
            });
            save_pair(host, *prior, point, full, &summary);
            compared_pairs += 1;
            incomplete_pairs += u64::from(summary.apply(&mut totals, &mut unobserved));
        }
        previous = Some((point, Some(value)));
    }
    let sections = rows(totals);
    Ok(json!({
        "uid": uid, "day": day, "timezone": "UTC+08:00", "from": start, "to_exclusive": end,
        "artifact_min_rarity": if full { 1 } else { 4 },
        "baseline_at": baseline_at, "observations": observations, "compared_pairs": compared_pairs,
        "incomplete_pairs": incomplete_pairs, "unreadable_observations": unreadable,
        "unobserved_sections": unobserved, "sections": sections,
    }))
}
