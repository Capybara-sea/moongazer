// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The wish keys held: each account's newest until it expires, in memory and
//! in Windows Credential Manager, so that neither a new login nor closing the
//! app loses it. Where the store fails, memory alone has to do.
//!
//! A key is a password while it lasts: never logged, never in a file or the
//! database.

use std::collections::HashMap;
use std::io;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use teyvatme_core::wish::link::{KEY_LIFETIME, WishKey};

use super::wishes::key_of_link;
use crate::win::credentials;

/// Where the accounts' keys are kept while the app is closed, by UID.
pub trait KeyStore: Send {
    fn load(&self) -> io::Result<Vec<(u64, Vec<u8>)>>;
    fn save(&self, uid: u64, saved: &[u8]) -> io::Result<()>;
    fn remove(&self, uid: u64) -> io::Result<()>;
}

/// One Windows Credential Manager entry for each account: an entry holds
/// 2560 bytes at most, about one link.
pub struct CredentialStore {
    prefix: String,
}

impl CredentialStore {
    /// `identifier` keeps the keys of a test or development build apart.
    pub fn new(identifier: &str) -> Self {
        Self {
            prefix: format!("{identifier}/WishLink/v1/"),
        }
    }
}

impl KeyStore for CredentialStore {
    fn load(&self) -> io::Result<Vec<(u64, Vec<u8>)>> {
        let found = credentials::list(&self.prefix)?;
        Ok(found
            .into_iter()
            .filter_map(|(target, saved)| {
                let uid = target.strip_prefix(&self.prefix)?.parse().ok()?;
                Some((uid, saved))
            })
            .collect())
    }

    fn save(&self, uid: u64, saved: &[u8]) -> io::Result<()> {
        credentials::write(&format!("{}{uid}", self.prefix), saved)
    }

    fn remove(&self, uid: u64) -> io::Result<()> {
        credentials::remove(&format!("{}{uid}", self.prefix))
    }
}

/// A key as the store has it. No `Debug`: the link carries the key.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Saved {
    link: String,
    received_at: i64,
    pasted: bool,
}

#[derive(Clone)]
pub struct Held {
    pub key: WishKey,
    /// In Unix milliseconds: the key's own `Instant` does not outlive the app.
    received_at: i64,
    /// From a link pasted in, not from the game.
    pub pasted: bool,
}

impl Held {
    fn is_fresh(&self, now: i64) -> bool {
        // Both ways: the computer's clock may have been set back since.
        u128::from(now.abs_diff(self.received_at)) < KEY_LIFETIME.as_millis()
    }

    fn to_saved(&self) -> io::Result<Vec<u8>> {
        Ok(serde_json::to_vec(&Saved {
            link: self.key.wish_url(),
            received_at: self.received_at,
            pasted: self.pasted,
        })?)
    }

    fn from_saved(uid: u64, saved: &[u8]) -> Option<Self> {
        let saved: Saved = serde_json::from_slice(saved).ok()?;
        let key = key_of_link(&saved.link, Instant::now())?;
        Some(Self {
            key: key.with_uid(Some(u32::try_from(uid).ok()?)),
            received_at: saved.received_at,
            pasted: saved.pasted,
        })
    }
}

pub struct WishKeys {
    accounts: HashMap<u64, Held>,
    /// The newest key whose account is not known yet, in memory only.
    unknown: Option<Held>,
    store: Box<dyn KeyStore>,
}

impl WishKeys {
    /// With the keys `store` still has; those expired or unreadable go.
    pub fn load(store: Box<dyn KeyStore>, now: i64) -> Self {
        let saved = store.load().unwrap_or_else(|error| {
            tracing::warn!(%error, "reading the saved wish keys failed");
            Vec::new()
        });
        let mut keys = Self {
            accounts: HashMap::new(),
            unknown: None,
            store,
        };
        for (uid, saved) in saved {
            match Held::from_saved(uid, &saved) {
                Some(held) => {
                    keys.accounts.insert(uid, held);
                }
                None => keys.remove(uid),
            }
        }
        keys.prune(now);
        keys
    }

    /// The accounts with a key.
    pub fn uids(&self) -> impl Iterator<Item = u64> {
        self.accounts.keys().copied()
    }

    /// The fresh key of the account `uid`; `None` asks for the one whose
    /// account is not known.
    pub fn get(&self, uid: Option<u64>, now: i64) -> Option<&Held> {
        match uid {
            Some(uid) => self.accounts.get(&uid),
            None => self.unknown.as_ref(),
        }
        .filter(|held| held.is_fresh(now))
    }

    /// Takes a key as it arrives and says which account it is kept for. One
    /// held already keeps the time it first came.
    pub fn receive(&mut self, key: WishKey, pasted: bool, now: i64) -> Option<u64> {
        self.prune(now);
        let held = Held {
            received_at: now,
            pasted,
            key,
        };
        if let Some(uid) = held.key.uid() {
            self.learned(&held.key, uid);
            self.keep(u64::from(uid), held);
            return Some(u64::from(uid));
        }
        let known = self
            .accounts
            .iter()
            .find(|(_, account)| account.key.same_key(&held.key))
            .map(|(&uid, _)| uid);
        if known.is_none() && !self.is_unknown(&held.key) {
            self.unknown = Some(held);
        }
        known
    }

    /// `key` turned out to be the account `uid`'s.
    pub fn learned(&mut self, key: &WishKey, uid: u32) {
        if self.is_unknown(key)
            && let Some(mut held) = self.unknown.take()
        {
            held.key = held.key.with_uid(Some(uid));
            self.keep(u64::from(uid), held);
        }
    }

    /// The game's API refused `key`.
    pub fn expired(&mut self, key: &WishKey) {
        if self.is_unknown(key) {
            self.unknown = None;
        }
        self.remove_where(|held| held.key.same_key(key));
    }

    /// Drops the keys past their lifetime.
    pub fn prune(&mut self, now: i64) {
        self.unknown.take_if(|held| !held.is_fresh(now));
        self.remove_where(|held| !held.is_fresh(now));
    }

    pub fn remove(&mut self, uid: u64) {
        self.accounts.remove(&uid);
        if let Err(error) = self.store.remove(uid) {
            tracing::warn!(%error, "removing a saved wish key failed");
        }
    }

    pub fn clear(&mut self) {
        self.unknown = None;
        self.remove_where(|_| true);
    }

    fn is_unknown(&self, key: &WishKey) -> bool {
        self.unknown
            .as_ref()
            .is_some_and(|held| held.key.same_key(key))
    }

    fn remove_where(&mut self, gone: impl Fn(&Held) -> bool) {
        let uids: Vec<u64> = self
            .accounts
            .iter()
            .filter(|(_, held)| gone(held))
            .map(|(&uid, _)| uid)
            .collect();
        for uid in uids {
            self.remove(uid);
        }
    }

    /// Keeps `held` for the account `uid`, unless it has that key or a newer one.
    fn keep(&mut self, uid: u64, held: Held) {
        if self.accounts.get(&uid).is_some_and(|account| {
            account.key.same_key(&held.key) || account.received_at > held.received_at
        }) {
            return;
        }
        if let Err(error) = held
            .to_saved()
            .and_then(|saved| self.store.save(uid, &saved))
        {
            tracing::warn!(%error, "saving a wish key failed, it is kept in memory only");
        }
        self.accounts.insert(uid, held);
    }
}

#[cfg(test)]
pub mod tests {
    use std::sync::{Arc, Mutex};

    use super::super::wishes::lock;
    use super::*;

    const A: u32 = 100_000_001;
    const B: u32 = 100_000_002;
    const NOW: i64 = 1_800_000_000_000;
    const HOUR: i64 = 60 * 60 * 1000;

    /// What is saved, shared with the test; `broken` fails every call.
    #[derive(Clone, Default)]
    pub struct FakeStore {
        pub saved: Arc<Mutex<HashMap<u64, Vec<u8>>>>,
        pub broken: bool,
    }

    impl FakeStore {
        fn check(&self) -> io::Result<()> {
            if self.broken {
                Err(io::ErrorKind::Unsupported.into())
            } else {
                Ok(())
            }
        }

        pub fn uids(&self) -> Vec<u64> {
            let mut uids: Vec<u64> = lock(&self.saved).keys().copied().collect();
            uids.sort_unstable();
            uids
        }
    }

    impl KeyStore for FakeStore {
        fn load(&self) -> io::Result<Vec<(u64, Vec<u8>)>> {
            self.check()?;
            let saved = lock(&self.saved);
            Ok(saved.iter().map(|(&uid, s)| (uid, s.clone())).collect())
        }

        fn save(&self, uid: u64, saved: &[u8]) -> io::Result<()> {
            self.check()?;
            lock(&self.saved).insert(uid, saved.to_vec());
            Ok(())
        }

        fn remove(&self, uid: u64) -> io::Result<()> {
            self.check()?;
            lock(&self.saved).remove(&uid);
            Ok(())
        }
    }

    fn key(name: &str, uid: Option<u32>) -> WishKey {
        WishKey::new(name, "hk4e_cn", Instant::now()).with_uid(uid)
    }

    fn open(store: &FakeStore, now: i64) -> WishKeys {
        WishKeys::load(Box::new(store.clone()), now)
    }

    fn holds(keys: &WishKeys, uid: Option<u32>, now: i64, name: &str) -> bool {
        keys.get(uid.map(u64::from), now)
            .is_some_and(|held| held.key.same_key(&key(name, None)))
    }

    #[test]
    fn a_key_outlives_the_app_until_it_expires() {
        let store = FakeStore::default();
        let mut keys = open(&store, NOW);
        keys.receive(key("first+/=", Some(A)), false, NOW);
        drop(keys);

        let keys = open(&store, NOW + 23 * HOUR);
        assert!(holds(&keys, Some(A), NOW + 23 * HOUR, "first+/="));
        let held = keys.get(Some(A.into()), NOW + 23 * HOUR).unwrap();
        assert_eq!(held.key.uid(), Some(A));
        assert!(!held.pasted);
        assert!(keys.get(Some(A.into()), NOW + 24 * HOUR).is_none());
        assert_eq!(store.uids(), [u64::from(A)]);
        drop(keys);

        let keys = open(&store, NOW + 24 * HOUR);
        assert!(keys.accounts.is_empty() && store.uids().is_empty());
    }

    #[test]
    fn a_key_expiring_while_the_app_runs_goes_from_both() {
        let store = FakeStore::default();
        let mut keys = open(&store, NOW);
        keys.receive(key("a", Some(A)), false, NOW);
        keys.receive(key("b", Some(B)), false, NOW + HOUR);
        keys.receive(key("pasted", None), true, NOW);
        keys.prune(NOW + 24 * HOUR);
        assert_eq!(store.uids(), [u64::from(B)]);
        assert!(keys.unknown.is_none());
    }

    #[test]
    fn the_newest_key_of_each_account_is_kept() {
        let store = FakeStore::default();
        let mut keys = open(&store, NOW);
        keys.receive(key("old", Some(A)), false, NOW);
        keys.receive(key("other", Some(B)), false, NOW);
        keys.receive(key("new", Some(A)), false, NOW + HOUR);
        // Coming again does not renew it.
        keys.receive(key("new", Some(A)), false, NOW + 2 * HOUR);
        for keys in [keys, open(&store, NOW + 2 * HOUR)] {
            assert!(holds(&keys, Some(A), NOW + 2 * HOUR, "new"));
            assert!(holds(&keys, Some(B), NOW + 2 * HOUR, "other"));
            assert!(keys.get(Some(A.into()), NOW + 25 * HOUR).is_none());
        }
    }

    #[test]
    fn a_pasted_key_is_saved_once_its_account_is_known() {
        let store = FakeStore::default();
        let mut keys = open(&store, NOW);
        let pasted = key("pasted", None);
        assert_eq!(keys.receive(pasted.clone(), true, NOW), None);
        assert!(holds(&keys, None, NOW, "pasted") && store.uids().is_empty());
        keys.learned(&key("another", None), B);
        assert!(store.uids().is_empty());

        keys.learned(&pasted, A);
        assert!(keys.unknown.is_none());
        assert!(holds(&keys, Some(A), NOW, "pasted"));
        assert!(
            open(&store, NOW)
                .get(Some(A.into()), NOW)
                .is_some_and(|held| held.pasted)
        );
        // Pasted again: still that account's, from the first time.
        assert_eq!(
            keys.receive(pasted, true, NOW + 2 * HOUR),
            Some(u64::from(A))
        );
        assert!(keys.unknown.is_none());
        assert!(keys.get(Some(A.into()), NOW + 25 * HOUR).is_none());
    }

    #[test]
    fn a_key_found_to_be_an_accounts_does_not_replace_a_newer_one() {
        let mut keys = open(&FakeStore::default(), NOW);
        let pasted = key("pasted", None);
        keys.receive(pasted.clone(), true, NOW);
        keys.receive(key("game", Some(A)), false, NOW + 1);
        keys.learned(&pasted, A);
        assert!(holds(&keys, Some(A), NOW + 1, "game"));
        assert!(keys.unknown.is_none());
    }

    #[test]
    fn a_refused_key_goes_from_both_and_the_others_stay() {
        let store = FakeStore::default();
        let mut keys = open(&store, NOW);
        keys.receive(key("a", Some(A)), false, NOW);
        keys.receive(key("b", Some(B)), false, NOW);
        keys.expired(&key("a", None));
        assert!(keys.get(Some(A.into()), NOW).is_none());
        assert!(holds(&keys, Some(B), NOW, "b"));
        assert_eq!(store.uids(), [u64::from(B)]);
    }

    #[test]
    fn a_store_that_fails_leaves_memory_working() {
        let store = FakeStore {
            broken: true,
            ..FakeStore::default()
        };
        let mut keys = open(&store, NOW);
        keys.receive(key("a", Some(A)), false, NOW);
        keys.receive(key("b", Some(B)), false, NOW);
        assert!(holds(&keys, Some(A), NOW, "a"));
        keys.remove(A.into());
        assert!(keys.get(Some(A.into()), NOW).is_none());
        keys.clear();
        assert!(keys.accounts.is_empty());
    }

    #[test]
    fn an_unreadable_entry_is_removed() {
        let store = FakeStore::default();
        lock(&store.saved).insert(1, b"{}".to_vec());
        assert!(open(&store, NOW).accounts.is_empty());
        assert!(store.uids().is_empty());
    }

    /// Against the real Credential Manager, under a name of its own, with a
    /// key as long as the game's.
    #[cfg(windows)]
    #[test]
    #[ignore = "writes to the user's Credential Manager"]
    fn a_key_is_read_back_from_the_credential_manager() {
        let open = || {
            let store = CredentialStore::new("io.github.capybara-sea.moongazer.key-test");
            WishKeys::load(Box::new(store), NOW)
        };
        let name = "k".repeat(1450);
        open().receive(key(&name, Some(A)), false, NOW);
        let mut keys = open();
        let read_back = holds(&keys, Some(A), NOW, &name);
        keys.clear();
        assert!(read_back);
        assert!(open().accounts.is_empty());
    }
}
