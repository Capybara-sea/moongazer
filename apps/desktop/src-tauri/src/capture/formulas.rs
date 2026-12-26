// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Crafting bench formulas learned while playing. Upstream reads them from a
//! list the server sends once, at login, and no recording has what it sends
//! when one is learned. The item that teaches it leaves the bag, though: such
//! an item can only be used, so one less of it is its formula learned. The
//! formula joins the login's list, which goes to upstream again.

use std::collections::HashMap;

use teyvatme_protocol::{CommandMatch, RecordsMessage};

pub struct Formulas {
    /// The formula each item teaches, by item id.
    taught: HashMap<u32, u32>,
    /// The bag's items that teach one, by guid: formula and count.
    bag: HashMap<u64, (u32, u32)>,
    /// The login's list of learned formulas: one list, of their ids.
    learned: Option<RecordsMessage>,
}

impl Formulas {
    pub fn new(taught: HashMap<u32, u32>) -> Self {
        Self {
            taught,
            bag: HashMap::new(),
            learned: None,
        }
    }

    pub fn new_login(&mut self) {
        self.bag.clear();
        self.learned = None;
    }

    /// Keeps the list upstream took as the learned formulas.
    pub fn keep(&mut self, list: RecordsMessage) {
        self.learned = Some(list);
    }

    /// Follows the item messages of a batch, as `Furnishings` does. When one
    /// used an item up, the list with its formula, for upstream, and the id
    /// of the command that did; nothing without a login's list.
    pub fn note(&mut self, classified: &[(u16, CommandMatch)]) -> Option<(u16, CommandMatch)> {
        let mut changed = None;
        for (id, found) in classified {
            let mut used = Vec::new();
            match found {
                CommandMatch::Items(items) | CommandMatch::ChangedItems(items) => {
                    for item in items.iter().filter(|item| item.has_material()) {
                        let Some(&formula) = self.taught.get(&item.item_id) else {
                            continue;
                        };
                        let count = item.material().count;
                        let before = match count {
                            0 => self.bag.remove(&item.guid),
                            _ => self.bag.insert(item.guid, (formula, count)),
                        };
                        if before.is_some_and(|(_, before)| count < before) {
                            used.push(formula);
                        }
                    }
                }
                CommandMatch::DeletedItems(guids) => {
                    let gone = guids.iter().filter_map(|guid| self.bag.remove(guid));
                    used.extend(gone.map(|(formula, _)| formula));
                }
                _ => {}
            }
            for formula in used.into_iter().map(u64::from) {
                let list = self
                    .learned
                    .as_mut()
                    .and_then(|l| l.lists.values_mut().next());
                if let Some(list) = list
                    && !list.contains(&formula)
                {
                    list.push(formula);
                    changed = Some(*id);
                }
            }
        }
        Some((changed?, CommandMatch::Records(self.learned.clone()?)))
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use teyvatme_protocol::r#gen::protos::{Item, Material};

    use super::*;

    const ITEM: u32 = 221_036;
    const FORMULA: u32 = 22_034;
    const OTHER: (u32, u32) = (221_037, 22_035);
    const GUID: u64 = 77;

    fn item(item_id: u32, guid: u64, count: u32) -> Item {
        let mut item = Item::new();
        item.item_id = item_id;
        item.guid = guid;
        let mut material = Material::new();
        material.count = count;
        item.set_material(material);
        item
    }

    fn changed(item: Item) -> [(u16, CommandMatch); 1] {
        [(5, CommandMatch::ChangedItems(vec![item]))]
    }

    fn deleted(guid: u64) -> [(u16, CommandMatch); 1] {
        [(6, CommandMatch::DeletedItems(vec![guid]))]
    }

    fn list(formulas: &[u64]) -> RecordsMessage {
        RecordsMessage {
            records: Vec::new(),
            varints: BTreeMap::new(),
            lists: BTreeMap::from([(9, formulas.to_vec())]),
        }
    }

    /// Logged in with `count` of the item in the bag.
    fn logged_in(count: u32, learned: &[u64]) -> Formulas {
        let mut formulas = Formulas::new(HashMap::from([(ITEM, FORMULA), OTHER]));
        let bag = vec![item(ITEM, GUID, count), item(101_301, 8, 40)];
        assert!(formulas.note(&[(1, CommandMatch::Items(bag))]).is_none());
        formulas.keep(list(learned));
        formulas
    }

    fn taken(found: Option<(u16, CommandMatch)>) -> Option<(u16, Vec<u64>)> {
        found.map(|(id, found)| {
            let CommandMatch::Records(list) = found else {
                panic!("a list changed");
            };
            (id, list.lists[&9].clone())
        })
    }

    #[test]
    fn using_an_item_up_learns_its_formula() {
        let mut last = logged_in(1, &[22_001]);
        assert_eq!(
            taken(last.note(&deleted(GUID))),
            Some((6, vec![22_001, 22_034]))
        );
        let mut one_of_two = logged_in(2, &[22_001]);
        assert_eq!(
            taken(one_of_two.note(&changed(item(ITEM, GUID, 1)))),
            Some((5, vec![22_001, 22_034]))
        );
        // The other one: known by now.
        assert!(one_of_two.note(&deleted(GUID)).is_none());
    }

    #[test]
    fn an_item_bought_is_learned_only_once_used() {
        let mut formulas = logged_in(1, &[22_001]);
        assert!(formulas.note(&changed(item(ITEM, GUID, 2))).is_none());
        assert!(formulas.note(&changed(item(OTHER.0, 9, 1))).is_none());
        assert_eq!(
            taken(formulas.note(&deleted(9))),
            Some((6, vec![22_001, 22_035]))
        );
    }

    #[test]
    fn other_items_and_formulas_already_learned_change_nothing() {
        let mut formulas = logged_in(1, &[22_001, 22_034]);
        assert!(formulas.note(&changed(item(101_301, 8, 39))).is_none());
        assert!(formulas.note(&deleted(8)).is_none());
        assert!(formulas.note(&deleted(GUID)).is_none());
    }

    #[test]
    fn nothing_is_learned_without_a_logins_list_or_from_the_last_logins_bag() {
        let mut formulas = logged_in(1, &[22_001]);
        formulas.learned = None;
        assert!(formulas.note(&deleted(GUID)).is_none());
        let mut formulas = logged_in(2, &[22_001]);
        formulas.new_login();
        // The next login's bag has fewer.
        let bag = [(1, CommandMatch::Items(vec![item(ITEM, GUID, 1)]))];
        assert!(formulas.note(&bag).is_none());
        formulas.keep(list(&[22_001]));
        assert!(formulas.note(&changed(item(ITEM, GUID, 1))).is_none());
    }
}
