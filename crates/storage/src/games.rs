// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

// A file import updates one game's profile. Keep these out of the Genshin
// snapshot, backup, automatic sync and wish queries, even for identical UIDs.

use std::collections::HashMap;
use std::path::PathBuf;

use account::games::{Game, Profile};
use anyhow::Result;
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};

use super::{Db, compress, decompress};

/// The inventory file chosen in the native picker, one per game.
#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct GameSource {
    pub path: PathBuf,
    pub uid: u32,
    pub anonymous: bool,
    pub digest: [u8; 32],
}

fn source_key(game: Game) -> String {
    format!("game-source-{}", game.key())
}

pub(super) fn create_profiles(tx: &Transaction<'_>) -> Result<()> {
    tx.execute_batch(
        "CREATE TABLE game_profiles (
            game TEXT NOT NULL,
            uid INTEGER NOT NULL,
            updated INTEGER NOT NULL,
            profile BLOB NOT NULL,
            PRIMARY KEY(game, uid)
        ) WITHOUT ROWID;",
    )?;
    Ok(())
}

fn decode(bytes: Vec<u8>) -> Result<Profile> {
    Ok(serde_json::from_slice(&decompress(&bytes)?)?)
}

fn load(conn: &Connection, game: Game, uid: u32) -> Result<Option<Profile>> {
    conn.query_row(
        "SELECT profile FROM game_profiles WHERE game = ?1 AND uid = ?2",
        params![game.key(), uid],
        |row| row.get(0),
    )
    .optional()?
    .map(decode)
    .transpose()
}

impl Db {
    pub fn game_source(&self, game: Game) -> Result<Option<GameSource>> {
        self.setting(&source_key(game))?
            .map(|s| serde_json::from_str(&s))
            .transpose()
            .map_err(Into::into)
    }

    pub fn stop_game_source(&self, game: Game) -> Result<()> {
        self.conn
            .execute("DELETE FROM settings WHERE key = ?1", [source_key(game)])?;
        Ok(())
    }

    pub fn game_profile(&self, game: Game, uid: u32) -> Result<Option<Profile>> {
        load(&self.conn, game, uid)
    }

    pub fn game_profiles(&self, game: Game) -> Result<Vec<Profile>> {
        let mut select = self.conn.prepare(
            "SELECT profile FROM game_profiles WHERE game = ?1 ORDER BY updated DESC, uid",
        )?;
        let rows = select.query_map([game.key()], |row| row.get(0))?;
        rows.map(|row| decode(row?)).collect()
    }

    pub fn import_game_profile(&mut self, game: Game, input: Profile, now: i64) -> Result<usize> {
        self.save_game_profile(game, input, now, None)
    }

    pub fn save_game_profile(
        &mut self,
        game: Game,
        input: Profile,
        now: i64,
        source: Option<&GameSource>,
    ) -> Result<usize> {
        let tx = self.conn.transaction()?;
        let key = game.key();
        let uid = input.uid;
        let mut profile = load(&tx, game, uid)?.unwrap_or_else(|| Profile {
            uid,
            ..Profile::default()
        });

        let before = profile.pulls.len();
        if !input.pulls.is_empty() {
            profile.timezone = input.timezone.or(profile.timezone);
            if before == 0 || profile.pulls.iter().all(|p| !p.extra.contains_key("name")) {
                profile.lang = input.lang;
            } else if input.lang != profile.lang {
                profile.lang = None;
            }
            // A second export can supply fields the first one left out.
            let mut ids: HashMap<_, _> = profile
                .pulls
                .iter()
                .enumerate()
                .map(|(i, p)| (p.id.clone(), i))
                .collect();
            for pull in input.pulls {
                if let Some(&index) = ids.get(&pull.id) {
                    let kept = &mut profile.pulls[index];
                    if kept.item == pull.item && kept.banner == pull.banner {
                        kept.rank = kept.rank.or(pull.rank);
                        for (key, value) in pull.extra {
                            kept.extra.entry(key).or_insert(value);
                        }
                    }
                } else {
                    ids.insert(pull.id.clone(), profile.pulls.len());
                    profile.pulls.push(pull);
                }
            }
        }
        let added = profile.pulls.len() - before;
        if added > 0 {
            profile
                .pulls
                .sort_by(|a, b| (b.time, b.id.len(), &b.id).cmp(&(a.time, a.id.len(), &a.id)));
            profile.pulls_at = Some(now);
        }
        // Scanners can emit empty arrays when a category was not scanned.
        let incoming = input.inventory;
        let inventory = &mut profile.inventory;
        if !incoming.characters.is_empty()
            || !incoming.weapons.is_empty()
            || !incoming.gear.is_empty()
            || incoming.full_discs
        {
            if !incoming.characters.is_empty() {
                inventory.characters = incoming.characters;
            }
            if !incoming.weapons.is_empty() {
                inventory.weapons = incoming.weapons;
            }
            if !incoming.gear.is_empty() || incoming.full_discs {
                let mut gear = incoming.gear;
                if game == Game::Zzz && incoming.screen {
                    // The scanner can be restricted to S. Never discard other ranks.
                    let ranks: std::collections::HashSet<_> =
                        gear.iter().map(|g| g.rarity.clone()).collect();
                    gear.extend(std::mem::take(&mut inventory.gear).into_iter().filter(|g| {
                        let rank = match g.rarity.as_str() {
                            "4" => "S",
                            "3" => "A",
                            "2" => "B",
                            other => other,
                        };
                        !ranks.contains(rank)
                    }));
                }
                inventory.gear = gear;
                inventory.full_discs = incoming.full_discs;
            }
            if !incoming.screen {
                inventory.team = incoming.team;
            }
            inventory.jade = incoming.jade.or(inventory.jade);
            inventory.shards = incoming.shards.or(inventory.shards);
            inventory.material_types = incoming.material_types.or(inventory.material_types);
            profile.inventory_at = Some(now);
        }
        let bytes = compress(&serde_json::to_vec(&profile)?)?;
        tx.execute(
            "INSERT INTO game_profiles (game, uid, updated, profile) VALUES (?1,?2,?3,?4)
             ON CONFLICT(game,uid) DO UPDATE SET updated=excluded.updated, profile=excluded.profile",
            params![key, uid, now, bytes],
        )?;
        if let Some(source) = source {
            anyhow::ensure!(source.uid == uid, "inventory source mismatch");
            tx.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![source_key(game), serde_json::to_string(source)?],
            )?;
        }
        tx.commit()?;
        Ok(added)
    }

    pub fn delete_game_profile(&mut self, game: Game, uid: u32) -> Result<()> {
        let stop = self
            .game_source(game)?
            .is_some_and(|source| source.uid == uid);
        let tx = self.conn.transaction()?;
        if stop {
            tx.execute("DELETE FROM settings WHERE key = ?1", [source_key(game)])?;
        }
        tx.execute(
            "DELETE FROM game_profiles WHERE game = ?1 AND uid = ?2",
            params![game.key(), uid],
        )?;
        tx.commit()?;
        Ok(())
    }
}
