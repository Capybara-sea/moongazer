// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Recipes, furnishing blueprints and the Serenitea Pot's music while
//! playing. Upstream reads them from lists the server sends once, at login.
//! Learning a recipe, cooking one, learning a blueprint and putting a Radiant
//! Spincrystal in the Pot send small messages instead (7.2: a learned recipe
//! `{9: {3: id}}`; the cook's answer with the recipe's entry `{2:
//! proficiency, 3: id}` among other fields; the new track `{4: [music id]}`,
//! next to the bag's crystal being used up), which upstream does not read.
//!
//! The login's lists are kept, such a message changes them, and the result
//! goes to upstream as the login's list would. A recipe entry's field numbers
//! change with the game version, so they are learned from the login's list.
//! Other messages hold recipe and music ids too, so an entry is taken only as
//! a new recipe at proficiency 0 or as one step up for a held one, and a
//! track only when its crystals are not held yet and the same packet names
//! their item ids.
//!
//! A learned blueprint, of a furnishing or of a set, comes as the login's
//! message again with only the new id in its list (7.3: `{7: [id]}` and
//! `{1: [id]}`), too short for upstream to believe. It is told by the login
//! message's command id and the list's field number.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use teyvatme_protocol::{CommandMatch, GameCommand, Record, RecordsMessage};

use super::anecdotes::{Value, parse};

/// A message with a recipe entry or a new track is a short one.
const SHORT: usize = 64;
/// More tracks than one message adds.
const MAX_NEW_TRACKS: usize = 5;

pub struct Collections {
    /// Each recipe's most proficiency, by recipe id.
    recipe_max: BTreeMap<u32, u32>,
    /// Each Radiant Spincrystal's item id, by music id.
    crystal_items: BTreeMap<u32, u32>,
    recipes: Option<Recipes>,
    /// The login's music list: one list, of music ids.
    music: Option<RecordsMessage>,
    /// The login's lists of learned blueprints (furnishings, sets), by
    /// command id: one list each.
    blueprints: HashMap<u16, RecordsMessage>,
}

/// The login's recipe list and its entries' field numbers.
pub struct Recipes {
    list: RecordsMessage,
    id: u32,
    proficiency: Option<u32>,
}

/// A login list upstream may take; kept once it has.
pub enum Candidate {
    Recipes(Recipes),
    Music(RecordsMessage),
}

impl Collections {
    pub fn new(recipe_max: BTreeMap<u32, u32>, crystal_items: BTreeMap<u32, u32>) -> Self {
        Self {
            recipe_max,
            crystal_items,
            recipes: None,
            music: None,
            blueprints: HashMap::new(),
        }
    }

    pub fn new_login(&mut self) {
        self.recipes = None;
        self.music = None;
        self.blueprints.clear();
    }

    /// `found` when it can be the login's recipe or music list.
    pub fn candidate(&self, found: &CommandMatch) -> Option<Candidate> {
        let CommandMatch::Records(records) = found else {
            return None;
        };
        if records.records.is_empty() {
            let [music] = records.lists.values().collect::<Vec<_>>()[..] else {
                return None;
            };
            let crystal = music
                .iter()
                .any(|id| u32::try_from(*id).is_ok_and(|id| self.crystal_items.contains_key(&id)));
            return (records.varints.is_empty() && crystal)
                .then(|| Candidate::Music(records.clone()));
        }
        let tags: BTreeSet<u32> = records
            .records
            .iter()
            .flat_map(|record| record.varints.keys().copied())
            .collect();
        let is_recipe =
            |value: &u64| u32::try_from(*value).is_ok_and(|id| self.recipe_max.contains_key(&id));
        let [id] = tags
            .iter()
            .copied()
            .filter(|tag| {
                records
                    .records
                    .iter()
                    .all(|record| record.varints.get(tag).is_some_and(is_recipe))
            })
            .collect::<Vec<_>>()[..]
        else {
            return None;
        };
        let others: Vec<u32> = tags.into_iter().filter(|tag| *tag != id).collect();
        Some(Candidate::Recipes(Recipes {
            list: records.clone(),
            id,
            proficiency: match others[..] {
                [proficiency] => Some(proficiency),
                _ => None,
            },
        }))
    }

    /// Keeps a candidate upstream took.
    pub fn keep(&mut self, candidate: Candidate) {
        match candidate {
            Candidate::Recipes(recipes) => self.recipes = Some(recipes),
            Candidate::Music(music) => self.music = Some(music),
        }
    }

    /// Keeps a list upstream took as learned blueprints. The first one stays:
    /// `update` adds what a later one brings, should the list come in parts.
    pub fn keep_blueprints(&mut self, command_id: u16, list: RecordsMessage) {
        self.blueprints.entry(command_id).or_insert(list);
    }

    /// Applies the packet's recipe, track and blueprint messages to the lists
    /// held; the lists that changed, for upstream, each with the command that
    /// changed it.
    pub fn update<'a>(
        &mut self,
        commands: &'a [GameCommand],
    ) -> Vec<(&'a GameCommand, CommandMatch)> {
        let mut changed = Vec::new();
        let received = || {
            commands
                .iter()
                .filter(|command| !command.sent && command.proto_data.len() <= SHORT)
        };
        for command in received() {
            if self.update_recipes(&command.proto_data)
                && let Some(recipes) = &self.recipes
            {
                changed.push((command, CommandMatch::Records(recipes.list.clone())));
            }
        }
        for command in received() {
            if self.update_music(&command.proto_data, commands)
                && let Some(music) = &self.music
            {
                changed.push((command, CommandMatch::Records(music.clone())));
            }
        }
        for command in commands.iter().filter(|command| !command.sent) {
            if let Some(held) = self.blueprints.get_mut(&command.command_id)
                && add_blueprints(held, &command.proto_data)
            {
                changed.push((command, CommandMatch::Records(held.clone())));
            }
        }
        changed
    }

    fn update_recipes(&mut self, raw: &[u8]) -> bool {
        let Some(recipes) = &mut self.recipes else {
            return false;
        };
        let Some(fields) = parse(raw) else {
            return false;
        };
        let mut changed = false;
        for field in fields {
            let Value::Bytes(body) = field.value else {
                continue;
            };
            let Some(entry) = entry(body, recipes.id, recipes.proficiency) else {
                continue;
            };
            let Some(&max) = self.recipe_max.get(&entry.0) else {
                continue;
            };
            if entry.1 > max {
                continue;
            }
            changed |= recipes.set(entry);
        }
        changed
    }

    fn update_music(&mut self, raw: &[u8], commands: &[GameCommand]) -> bool {
        let Some(list) = self
            .music
            .as_mut()
            .and_then(|music| music.lists.values_mut().next())
        else {
            return false;
        };
        let Some(fields) = parse(raw) else {
            return false;
        };
        let [field] = fields[..] else {
            return false;
        };
        let Value::Bytes(body) = field.value else {
            return false;
        };
        let Some(tracks) = packed(body) else {
            return false;
        };
        let items: Option<Vec<u64>> = tracks
            .iter()
            .map(|track| {
                let item = self.crystal_items.get(&u32::try_from(*track).ok()?)?;
                (!list.contains(track)).then_some(u64::from(*item))
            })
            .collect();
        let Some(items) = items else {
            return false;
        };
        if tracks.is_empty()
            || tracks.len() > MAX_NEW_TRACKS
            || !items.iter().all(|item| named(commands).contains(item))
        {
            return false;
        }
        list.extend(tracks);
        true
    }
}

impl Recipes {
    /// Takes a new recipe at proficiency 0, or a held one's next step.
    fn set(&mut self, (id, proficiency): (u32, u32)) -> bool {
        let held = self
            .list
            .records
            .iter_mut()
            .find(|record| record.varints.get(&self.id) == Some(&u64::from(id)));
        match (held, self.proficiency) {
            (None, _) if proficiency == 0 => {
                self.list.records.push(Record {
                    varints: BTreeMap::from([(self.id, u64::from(id))]),
                    lists: BTreeMap::new(),
                });
                true
            }
            (Some(record), Some(number)) => {
                let before = record.varints.get(&number).copied().unwrap_or(0);
                if u64::from(proficiency) != before + 1 {
                    return false;
                }
                record.varints.insert(number, u64::from(proficiency));
                true
            }
            _ => false,
        }
    }
}

/// Adds the ids `raw`, the held list's message again, has and the list lacks.
fn add_blueprints(held: &mut RecordsMessage, raw: &[u8]) -> bool {
    let Some((&number, list)) = held.lists.iter_mut().next() else {
        return false;
    };
    let Some(mut fields) = parse(raw) else {
        return false;
    };
    // The sets' login message has a flag beside its list.
    fields.retain(|field| !matches!(field.value, Value::Varint(_)));
    let [field] = fields[..] else {
        return false;
    };
    let Value::Bytes(body) = field.value else {
        return false;
    };
    let Some(ids) = packed(body).filter(|_| field.number == u64::from(number)) else {
        return false;
    };
    let before = list.len();
    for id in ids {
        if !list.contains(&id) {
            list.push(id);
        }
    }
    list.len() > before
}

/// The numbers the packet's received messages hold at their top level.
fn named(commands: &[GameCommand]) -> BTreeSet<u64> {
    commands
        .iter()
        .filter(|command| !command.sent)
        .flat_map(|command| parse(&command.proto_data).unwrap_or_default())
        .filter_map(|field| match field.value {
            Value::Varint(value) => Some(value),
            _ => None,
        })
        .collect()
}

/// A recipe entry, (id, proficiency): varints of the entry's numbers only.
fn entry(body: &[u8], id: u32, proficiency: Option<u32>) -> Option<(u32, u32)> {
    let mut values = BTreeMap::new();
    for field in parse(body)? {
        let Value::Varint(value) = field.value else {
            return None;
        };
        let number = u32::try_from(field.number).ok()?;
        if (number != id && Some(number) != proficiency) || values.insert(number, value).is_some() {
            return None;
        }
    }
    let get = |number| u32::try_from(values.get(&number).copied().unwrap_or(0)).ok();
    Some((
        u32::try_from(*values.get(&id)?).ok()?,
        proficiency.map_or(Some(0), get)?,
    ))
}

/// A packed list of varints.
fn packed(mut bytes: &[u8]) -> Option<Vec<u64>> {
    let mut values = Vec::new();
    while !bytes.is_empty() {
        let mut value = 0u64;
        let mut shift = 0;
        loop {
            let (&byte, rest) = bytes.split_first()?;
            bytes = rest;
            value |= u64::from(byte & 0x7f).checked_shl(shift)?;
            if byte & 0x80 == 0 {
                break;
            }
            shift += 7;
        }
        values.push(value);
    }
    Some(values)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LEARNED: u32 = 2117;
    const CRYSTAL: (u32, u32) = (713, 141_307);

    fn fresh() -> Collections {
        Collections::new(
            BTreeMap::from([(1001, 5), (1002, 10), (LEARNED, 10)]),
            BTreeMap::from([(101, 141_001), CRYSTAL]),
        )
    }

    fn put_varint(mut value: u64, out: &mut Vec<u8>) {
        while value >= 0x80 {
            out.push((value as u8) | 0x80);
            value >>= 7;
        }
        out.push(value as u8);
    }

    /// A message of varint fields; a 0 is left out, as the game does.
    fn message(fields: &[(u64, u64)]) -> Vec<u8> {
        let mut out = Vec::new();
        for &(number, value) in fields {
            if value != 0 {
                put_varint(number << 3, &mut out);
                put_varint(value, &mut out);
            }
        }
        out
    }

    fn bytes(number: u64, body: &[u8]) -> Vec<u8> {
        let mut out = Vec::new();
        put_varint(number << 3 | 2, &mut out);
        put_varint(body.len() as u64, &mut out);
        out.extend_from_slice(body);
        out
    }

    fn packed(values: &[u64]) -> Vec<u8> {
        let mut out = Vec::new();
        for &value in values {
            put_varint(value, &mut out);
        }
        out
    }

    fn received(data: Vec<u8>) -> GameCommand {
        GameCommand {
            command_id: 1,
            header_len: 0,
            data_len: u32::try_from(data.len()).unwrap(),
            proto_header: Vec::new(),
            proto_data: data,
            sent: false,
        }
    }

    /// The login's recipe list as 7.2 sends it: `{3: id, 2: proficiency}`.
    fn recipe_list(entries: &[(u32, u32)]) -> CommandMatch {
        CommandMatch::Records(RecordsMessage {
            records: entries
                .iter()
                .map(|&(id, proficiency)| Record {
                    varints: [(3, u64::from(id)), (2, u64::from(proficiency))]
                        .into_iter()
                        .filter(|(_, value)| *value != 0)
                        .collect(),
                    lists: BTreeMap::new(),
                })
                .collect(),
            varints: BTreeMap::from([(1, 3)]),
            lists: BTreeMap::new(),
        })
    }

    fn music_list(tracks: &[u64]) -> CommandMatch {
        CommandMatch::Records(RecordsMessage {
            records: Vec::new(),
            varints: BTreeMap::new(),
            lists: BTreeMap::from([(10, tracks.to_vec())]),
        })
    }

    const BLUEPRINTS: u16 = 20;
    const SETS: u16 = 21;

    /// The login's blueprint lists as 7.3 sends them: the furnishings' `{7:
    /// ids}`, the sets' `{1: ids, 5: 1}`.
    fn with_blueprints() -> Collections {
        let mut collections = fresh();
        for (command_id, number, varints) in [
            (BLUEPRINTS, 7, BTreeMap::new()),
            (SETS, 1, BTreeMap::from([(5, 1)])),
        ] {
            collections.keep_blueprints(
                command_id,
                RecordsMessage {
                    records: Vec::new(),
                    varints,
                    lists: BTreeMap::from([(number, vec![901, 902])]),
                },
            );
        }
        collections
    }

    fn command(command_id: u16, data: Vec<u8>) -> GameCommand {
        GameCommand {
            command_id,
            ..received(data)
        }
    }

    /// Each changed list, with the command id it came by.
    fn lists(changed: &[(&GameCommand, CommandMatch)]) -> Vec<(u16, BTreeMap<u32, Vec<u64>>)> {
        changed
            .iter()
            .map(|(command, found)| {
                let CommandMatch::Records(list) = found else {
                    panic!("a list changed");
                };
                (command.command_id, list.lists.clone())
            })
            .collect()
    }

    fn held(collections: &mut Collections, found: &CommandMatch) {
        let candidate = collections.candidate(found).expect("a login list");
        collections.keep(candidate);
    }

    fn recipes(changed: &[(&GameCommand, CommandMatch)]) -> BTreeMap<u32, u64> {
        let [(_, CommandMatch::Records(list))] = changed else {
            panic!("one list changed");
        };
        list.records
            .iter()
            .map(|record| {
                (
                    u32::try_from(record.varints[&3]).unwrap(),
                    record.varints.get(&2).copied().unwrap_or(0),
                )
            })
            .collect()
    }

    #[test]
    fn a_learned_recipe_is_added_and_cooking_it_raises_its_proficiency() {
        let mut collections = fresh();
        held(&mut collections, &recipe_list(&[(1001, 5), (1002, 3)]));
        let learned = [received(bytes(9, &message(&[(3, u64::from(LEARNED))])))];
        let changed = collections.update(&learned);
        assert_eq!(recipes(&changed)[&LEARNED], 0);
        // The cook's answer: its entry among other fields.
        let cooked = [received(
            [
                message(&[(1, 3)]),
                bytes(5, &message(&[(1, 108_000), (2, 1)])),
                bytes(13, &message(&[(2, 1), (3, u64::from(LEARNED))])),
                message(&[(14, 1)]),
            ]
            .concat(),
        )];
        let changed = collections.update(&cooked);
        assert_eq!(recipes(&changed)[&LEARNED], 1);
        assert_eq!(recipes(&changed)[&1002], 3);
        // The same answer again changes nothing.
        assert!(collections.update(&cooked).is_empty());
    }

    #[test]
    fn entries_that_are_not_a_learned_recipe_or_a_next_step_are_left_alone() {
        let mut collections = fresh();
        held(&mut collections, &recipe_list(&[(1001, 5), (1002, 3)]));
        for raw in [
            // A held recipe two steps up, one down, or past its most.
            bytes(13, &message(&[(2, 5), (3, 1002)])),
            bytes(13, &message(&[(2, 2), (3, 1002)])),
            bytes(13, &message(&[(2, 6), (3, 1001)])),
            // A recipe not held, already cooked.
            bytes(13, &message(&[(2, 1), (3, u64::from(LEARNED))])),
            // Not a recipe, or another field beside the entry's.
            bytes(9, &message(&[(3, 42)])),
            bytes(9, &message(&[(3, u64::from(LEARNED)), (4, 1)])),
            // A long message.
            [
                bytes(9, &message(&[(3, u64::from(LEARNED))])),
                bytes(10, &[0; SHORT]),
            ]
            .concat(),
        ] {
            assert!(collections.update(&[received(raw)]).is_empty());
        }
    }

    #[test]
    fn a_crystal_put_in_the_pot_adds_its_track() {
        let mut collections = fresh();
        held(&mut collections, &music_list(&[101, 10_001, 10_002]));
        let track = received(bytes(4, &packed(&[u64::from(CRYSTAL.0)])));
        let used = received(message(&[(2, 77), (6, u64::from(CRYSTAL.1))]));
        let packet = [track.clone(), used.clone()];
        let changed = collections.update(&packet);
        let [(_, CommandMatch::Records(list))] = &changed[..] else {
            panic!("the music list changed");
        };
        assert_eq!(
            list.lists[&10],
            vec![101, 10_001, 10_002, u64::from(CRYSTAL.0)]
        );
        // Once held, or without the crystal named, nothing.
        assert!(collections.update(&[track.clone(), used]).is_empty());
        let mut other = fresh();
        held(&mut other, &music_list(&[101, 10_001, 10_002]));
        assert!(other.update(&[track]).is_empty());
    }

    #[test]
    fn only_lists_of_recipes_or_with_a_crystal_are_candidates() {
        let collections = fresh();
        assert!(
            collections
                .candidate(&recipe_list(&[(1001, 1), (1002, 0)]))
                .is_some()
        );
        assert!(collections.candidate(&music_list(&[101, 10_001])).is_some());
        assert!(
            collections
                .candidate(&music_list(&[10_001, 10_002]))
                .is_none()
        );
        assert!(
            collections
                .candidate(&recipe_list(&[(1001, 1), (42, 0)]))
                .is_none()
        );
    }

    #[test]
    fn a_learned_blueprint_is_added_to_its_own_list() {
        let mut collections = with_blueprints();
        let furnishing = [command(BLUEPRINTS, bytes(7, &packed(&[903])))];
        assert_eq!(
            lists(&collections.update(&furnishing)),
            [(BLUEPRINTS, BTreeMap::from([(7, vec![901, 902, 903])]))]
        );
        let set = [command(SETS, bytes(1, &packed(&[904])))];
        let changed = collections.update(&set);
        assert_eq!(
            lists(&changed),
            [(SETS, BTreeMap::from([(1, vec![901, 902, 904])]))]
        );
        // The login message's flag stays.
        let CommandMatch::Records(list) = &changed[0].1 else {
            panic!("a list changed");
        };
        assert_eq!(list.varints, BTreeMap::from([(5, 1)]));
        // Held by now: nothing changes.
        assert!(collections.update(&furnishing).is_empty());
        assert!(collections.update(&set).is_empty());
    }

    #[test]
    fn messages_that_are_not_the_blueprint_lists_are_left_alone() {
        let mut collections = with_blueprints();
        let learned = bytes(7, &packed(&[903]));
        for other in [
            command(BLUEPRINTS + 100, learned.clone()),
            command(BLUEPRINTS, bytes(8, &packed(&[903]))),
            command(BLUEPRINTS, [learned.clone(), bytes(8, &[1])].concat()),
            GameCommand {
                sent: true,
                ..command(BLUEPRINTS, learned)
            },
        ] {
            assert!(collections.update(&[other]).is_empty());
        }
    }

    #[test]
    fn a_login_list_in_parts_is_put_together() {
        let mut collections = with_blueprints();
        let part = RecordsMessage {
            records: Vec::new(),
            varints: BTreeMap::new(),
            lists: BTreeMap::from([(7, vec![903, 904])]),
        };
        collections.keep_blueprints(BLUEPRINTS, part);
        let packet = [command(BLUEPRINTS, bytes(7, &packed(&[903, 904])))];
        assert_eq!(
            lists(&collections.update(&packet)),
            [(BLUEPRINTS, BTreeMap::from([(7, vec![901, 902, 903, 904])]))]
        );
    }

    #[test]
    fn a_new_login_forgets_the_blueprints() {
        let mut collections = with_blueprints();
        collections.new_login();
        let learned = [command(BLUEPRINTS, bytes(7, &packed(&[903])))];
        assert!(collections.update(&learned).is_empty());
    }
}
