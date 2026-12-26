// SPDX-License-Identifier: MIT

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{self, BufReader, Write};

use account::{Artifact, Character, Substat, Weapon};
use moongazer_ipc::api::{ArtifactQuery, Section};
use serde::Deserialize;
use serde_json::Value;

use super::windows_cli::{snapshot_reply, take, value};

const SLOTS: &[&str] = &["flower", "plume", "sands", "goblet", "circlet"];
const STATS: &[&str] = &[
    "hp",
    "hp_",
    "atk",
    "atk_",
    "def",
    "def_",
    "eleMas",
    "enerRech_",
    "critRate_",
    "critDMG_",
    "heal_",
    "physical_dmg_",
    "pyro_dmg_",
    "hydro_dmg_",
    "anemo_dmg_",
    "electro_dmg_",
    "dendro_dmg_",
    "cryo_dmg_",
    "geo_dmg_",
];
const ELEMENTS: &[&str] = &["pyro", "hydro", "anemo", "electro", "dendro", "cryo", "geo"];
const WEAPON_TYPES: &[&str] = &["sword", "claymore", "polearm", "bow", "catalyst"];
const UNEQUIPPED: &str = "unequipped";
const TRAVELER: &str = "Traveler";
const INVALID: &str = "invalid_arguments";

pub const ARTIFACTS_USAGE: &str = "moongazer-cli artifacts --uid UID [--slot SLOT] [--character CHARACTER] [--main-stat STAT] [--set SET] [--max-age SECONDS]";
pub const CHARACTERS_USAGE: &str = "moongazer-cli characters --uid UID [--name CHARACTER] [--element ELEMENT] [--weapon-type TYPE] [--min-level LEVEL] [--max-age SECONDS]";
pub const WEAPONS_USAGE: &str = "moongazer-cli weapons --uid UID [--name WEAPON] [--weapon-type TYPE] [--rarity STARS] [--character CHARACTER] [--min-level LEVEL] [--max-age SECONDS]";

type AliasesByKey = BTreeMap<String, Vec<String>>;

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Aliases {
    slots: AliasesByKey,
    stats: AliasesByKey,
    elements: AliasesByKey,
    weapon_types: AliasesByKey,
    traveler: Vec<String>,
    unequipped: Vec<String>,
}

#[derive(Deserialize)]
struct CharacterInfo {
    name: String,
    element: Option<String>,
    weapon: String,
}

#[derive(Deserialize)]
struct WeaponInfo {
    name: String,
    #[serde(rename = "type")]
    weapon_type: String,
    rarity: u32,
}

#[derive(Deserialize)]
struct ArtifactSetInfo {
    name: String,
}

#[derive(Default, Deserialize)]
struct Catalog {
    characters: BTreeMap<String, CharacterInfo>,
    weapons: BTreeMap<String, WeaponInfo>,
    sets: BTreeMap<String, ArtifactSetInfo>,
    aliases: Aliases,
}

impl Catalog {
    fn load() -> Result<Self, &'static str> {
        let path = std::env::current_exe()
            .map_err(|_| "catalog_unavailable")?
            .with_file_name("capture-pack")
            .join("inventory-catalog.json");
        match File::open(path) {
            Ok(file) => {
                serde_json::from_reader(BufReader::new(file)).map_err(|_| "invalid_catalog")
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Self::default()),
            Err(_) => Err("catalog_unavailable"),
        }
    }

    fn character(&self, input: &str) -> Result<String, &'static str> {
        if input.eq_ignore_ascii_case(TRAVELER)
            || self.aliases.traveler.iter().any(|name| name == input)
        {
            return Ok(TRAVELER.into());
        }
        name_key(
            input,
            self.characters
                .iter()
                .map(|(key, info)| (key, info.name.as_str())),
        )
    }

    fn wielder(&self, input: &str) -> Result<String, &'static str> {
        if input.eq_ignore_ascii_case(UNEQUIPPED)
            || self.aliases.unequipped.iter().any(|name| name == input)
        {
            return Ok(String::new());
        }
        let key = self.character(input)?;
        if is_traveler(&key) {
            return Ok(TRAVELER.into());
        }
        Ok(key)
    }
}

fn clean_name(input: &str) -> &str {
    input
        .trim()
        .trim_matches(['"', '\u{300c}', '\u{300d}', '\u{201c}', '\u{201d}'])
}

fn name_key<'a>(
    input: &str,
    entries: impl Iterator<Item = (&'a String, &'a str)>,
) -> Result<String, &'static str> {
    let mut matches =
        entries.filter_map(|(key, name)| (clean_name(input) == clean_name(name)).then_some(key));
    if let Some(key) = matches.next() {
        if matches.next().is_some() {
            return Err("ambiguous_name");
        }
        return Ok(key.clone());
    }
    if !input.is_empty() && input.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
        return Ok(input.into());
    }
    Err(INVALID)
}

fn alias(input: &str, keys: &[&str], aliases: &AliasesByKey) -> Result<String, &'static str> {
    keys.iter()
        .find(|key| {
            key.eq_ignore_ascii_case(input)
                || aliases
                    .get(**key)
                    .is_some_and(|names| names.iter().any(|name| name == input))
        })
        .map(|key| (*key).to_owned())
        .ok_or(INVALID)
}

fn option(
    args: &mut Vec<String>,
    flag: &str,
    parse: impl FnOnce(&str) -> Result<String, &'static str>,
) -> Result<Option<String>, &'static str> {
    take(args, flag)
        .map_err(|_| INVALID)?
        .as_deref()
        .map(parse)
        .transpose()
}

fn is_traveler(key: &str) -> bool {
    key.eq_ignore_ascii_case(TRAVELER)
        || key
            .split_at_checked(TRAVELER.len())
            .is_some_and(|(prefix, element)| {
                prefix.eq_ignore_ascii_case(TRAVELER)
                    && ELEMENTS.iter().any(|key| key.eq_ignore_ascii_case(element))
            })
}

fn matches(filter: Option<&str>, actual: &str) -> bool {
    filter.is_none_or(|expected| expected.eq_ignore_ascii_case(actual))
}

fn cell(value: &str) -> &str {
    if value.is_empty() || value.chars().any(char::is_control) {
        "-"
    } else {
        value
    }
}

fn wielder(location: &str) -> &str {
    if location.is_empty() {
        UNEQUIPPED
    } else {
        cell(location)
    }
}

fn artifact_substats(row: &Artifact) -> String {
    let mut parts = Vec::new();
    let mut append = |prefix: &str, stat: &Substat| {
        let key = if stat
            .key
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
        {
            cell(&stat.key)
        } else {
            "-"
        };
        let initial = stat
            .initial_value
            .map_or_else(|| "-".into(), |value| value.to_string());
        parts.push(format!("{prefix}{key}={}/{initial}", stat.value));
    };
    for stat in &row.substats {
        append("", stat);
    }
    for stat in &row.unactivated_substats {
        append("pending:", stat);
    }
    if parts.is_empty() {
        "-".into()
    } else {
        parts.join(",")
    }
}

enum Filter {
    Artifacts(ArtifactQuery),
    Characters {
        name: Option<String>,
        element: Option<String>,
        weapon_type: Option<String>,
        min_level: Option<u32>,
    },
    Weapons {
        name: Option<String>,
        weapon_type: Option<String>,
        rarity: Option<u32>,
        character: Option<String>,
        min_level: Option<u32>,
    },
}

impl Filter {
    fn parse(
        section: Section,
        args: &mut Vec<String>,
        catalog: &Catalog,
    ) -> Result<Self, &'static str> {
        let aliases = &catalog.aliases;
        let weapon_type = |args: &mut Vec<String>| {
            option(args, "--weapon-type", |input| {
                alias(input, WEAPON_TYPES, &aliases.weapon_types)
            })
        };
        let min_level = |args: &mut Vec<String>| value(args, "--min-level").map_err(|_| INVALID);
        let wielder =
            |args: &mut Vec<String>| option(args, "--character", |input| catalog.wielder(input));
        let filter = match section {
            Section::Artifacts => Self::Artifacts(ArtifactQuery {
                slot: option(args, "--slot", |input| alias(input, SLOTS, &aliases.slots))?,
                character: wielder(args)?,
                main_stat: option(args, "--main-stat", |input| {
                    alias(input, STATS, &aliases.stats)
                })?,
                set: option(args, "--set", |input| {
                    name_key(
                        input,
                        catalog
                            .sets
                            .iter()
                            .map(|(key, info)| (key, info.name.as_str())),
                    )
                })?,
            }),
            Section::Characters => {
                let element = option(args, "--element", |input| {
                    alias(input, ELEMENTS, &aliases.elements)
                })?;
                let weapon_type = weapon_type(args)?;
                if catalog.characters.is_empty() && (element.is_some() || weapon_type.is_some()) {
                    return Err("catalog_unavailable");
                }
                Self::Characters {
                    name: option(args, "--name", |input| catalog.character(input))?,
                    element,
                    weapon_type,
                    min_level: min_level(args)?,
                }
            }
            Section::Weapons => {
                let weapon_type = weapon_type(args)?;
                let rarity = value(args, "--rarity").map_err(|_| INVALID)?;
                if rarity.is_some_and(|stars| !(1..=5).contains(&stars)) {
                    return Err(INVALID);
                }
                if catalog.weapons.is_empty() && (weapon_type.is_some() || rarity.is_some()) {
                    return Err("catalog_unavailable");
                }
                Self::Weapons {
                    name: option(args, "--name", |input| {
                        name_key(
                            input,
                            catalog
                                .weapons
                                .iter()
                                .map(|(key, info)| (key, info.name.as_str())),
                        )
                    })?,
                    weapon_type,
                    rarity,
                    character: wielder(args)?,
                    min_level: min_level(args)?,
                }
            }
            Section::Materials => return Err(INVALID),
        };
        if !args.is_empty() {
            return Err(INVALID);
        }
        Ok(filter)
    }

    fn write(
        &self,
        data: &Value,
        catalog: &Catalog,
        mut output: impl Write,
    ) -> Result<(), &'static str> {
        match self {
            Self::Artifacts(query) => {
                let rows = Vec::<Artifact>::deserialize(data).map_err(|_| "invalid_response")?;
                for row in rows.iter().filter(|row| query.matches(row)) {
                    writeln!(
                        output,
                        "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
                        cell(&row.slot_key),
                        wielder(&row.location),
                        cell(&row.main_stat_key),
                        cell(&row.set_key),
                        row.rarity,
                        row.level,
                        row.lock,
                        artifact_substats(row)
                    )
                    .map_err(|_| "output_error")?;
                }
            }
            Self::Characters {
                name,
                element,
                weapon_type,
                min_level,
            } => {
                let rows = Vec::<Character>::deserialize(data).map_err(|_| "invalid_response")?;
                for row in rows {
                    let metadata = catalog.characters.get(&row.key);
                    let elem = metadata
                        .and_then(|item| item.element.as_deref())
                        .unwrap_or("");
                    let weapon = metadata.map_or("", |item| item.weapon.as_str());
                    let named = name.as_deref().is_none_or(|name| {
                        name.eq_ignore_ascii_case(&row.key)
                            || (name == TRAVELER && is_traveler(&row.key))
                    });
                    if named
                        && matches(element.as_deref(), elem)
                        && matches(weapon_type.as_deref(), weapon)
                        && min_level.is_none_or(|level| row.level >= level)
                    {
                        writeln!(
                            output,
                            "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
                            cell(&row.key),
                            cell(elem),
                            cell(weapon),
                            row.level,
                            row.ascension,
                            row.constellation,
                            row.talent.auto,
                            row.talent.skill,
                            row.talent.burst
                        )
                        .map_err(|_| "output_error")?;
                    }
                }
            }
            Self::Weapons {
                name,
                weapon_type,
                rarity,
                character,
                min_level,
            } => {
                let rows = Vec::<Weapon>::deserialize(data).map_err(|_| "invalid_response")?;
                for row in rows {
                    let metadata = catalog.weapons.get(&row.key);
                    let kind = metadata.map_or("", |item| item.weapon_type.as_str());
                    let stars = metadata.map(|item| item.rarity);
                    if matches(name.as_deref(), &row.key)
                        && matches(weapon_type.as_deref(), kind)
                        && matches(character.as_deref(), &row.location)
                        && rarity.is_none_or(|rarity| stars == Some(rarity))
                        && min_level.is_none_or(|level| row.level >= level)
                    {
                        let stars = stars.map_or_else(|| "-".into(), |stars| stars.to_string());
                        writeln!(
                            output,
                            "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
                            cell(&row.key),
                            cell(kind),
                            stars,
                            row.level,
                            row.ascension,
                            row.refinement,
                            wielder(&row.location),
                            row.lock
                        )
                        .map_err(|_| "output_error")?;
                    }
                }
            }
        }
        output.flush().map_err(|_| "output_error")
    }
}

pub fn run(section: Section, mut args: Vec<String>, output: impl Write) -> Result<(), String> {
    let uid = value(&mut args, "--uid")
        .map_err(|_| INVALID)?
        .ok_or(INVALID)?;
    let max_age = value(&mut args, "--max-age").map_err(|_| INVALID)?;
    let catalog = Catalog::load()?;
    let filter = Filter::parse(section, &mut args, &catalog)?;
    let artifact_query = match &filter {
        Filter::Artifacts(query) => Some(query.clone()),
        _ => None,
    };
    let reply = snapshot_reply(uid, section, max_age, artifact_query)?;
    write_inventory(section, &reply.data, &filter, &catalog, output)
}

pub fn write_unfiltered(section: Section, snapshot: &Value, output: impl Write) -> Result<(), String> {
    let catalog = Catalog::load()?;
    let filter = Filter::parse(section, &mut Vec::new(), &catalog)?;
    write_inventory(section, snapshot, &filter, &catalog, output)
}

fn write_inventory(
    section: Section,
    snapshot: &Value,
    filter: &Filter,
    catalog: &Catalog,
    output: impl Write,
) -> Result<(), String> {
    let data = snapshot.get("data").ok_or("invalid_response")?;
    if data.is_null() {
        return Err("snapshot_unobserved".into());
    }
    if snapshot["coverage"] == "partial" {
        eprintln!("moongazer-cli {}: snapshot_partial", section.key());
    }
    filter.write(data, catalog, output).map_err(Into::into)
}
