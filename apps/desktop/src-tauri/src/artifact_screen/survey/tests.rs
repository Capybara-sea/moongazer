// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::*;
use crate::artifact_screen::Line;

fn sample(selected: usize, changed: bool) -> Page {
    let words: Vocabulary = serde_json::from_value(serde_json::json!({
        "slots":["Flower"], "characters":["Fixture"], "sets":["Sample"],
        "mains":[["HP",false,[0]]],"stats":[["ATK","20"],["DEF","16"],["DEF","19"],["CRIT Rate","3.5%"]]
    }))
    .expect("synthetic vocabulary");
    let mut target = Target {
        character: "Fixture".into(),
        slot: "Flower".into(),
        set: "Sample".into(),
        main: ["HP".into(), "410".into()],
        substats: [("ATK", "20"), ("DEF", "19"), ("CRIT Rate", "3.5%")]
            .map(|(n, v)| [n.into(), v.into()])
            .to_vec(),
    };
    let def = if changed { "DEF +19" } else { "DEF +16" };
    let lines: Vec<_> = [
        "Flower",
        "HP 410",
        "+0",
        "ATK +20",
        def,
        "CRIT Rate +3.5%",
        "Sample",
        "Switch",
    ]
    .into_iter()
    .enumerate()
    .map(|(i, s)| Line {
        text: s.to_owned(),
        x: 0.8,
        y: 0.2 + i as f32 * 0.1,
    })
    .collect();
    let panel = panel::read(&lines, &words);
    assert!(panel.can_review(&words, &target));
    let candidates: Vec<Combination> = serde_json::from_value(serde_json::json!([
        {"set":0, "main":0, "stats":[0,1,3]},
        {"set":0, "main":0, "stats":[0,2,3]},
        {"set":0, "main":0, "stats":[0,2,3,4]}
    ]))
    .expect("synthetic combinations");
    let active = panel
        .unique(&candidates[..2])
        .expect("one distinct selection");
    assert_eq!(panel.unique(&candidates).is_some(), !changed);
    let found = panel.matches_target(&words, &target, active);
    assert_eq!(found, changed);
    target.slot = "Plume".into();
    assert!(!panel.can_review(&words, &target));
    let grid = Grid {
        squares: (0..4)
            .map(|i| Tile {
                x: 20 + i * 112,
                y: 108,
                width: 100,
                height: 121,
                selected: i == selected,
            })
            .collect(),
    };
    Page {
        grid,
        panel,
        selected,
        found,
        actions: [120; 128],
    }
}

#[test]
fn visits_candidates_in_order_and_skips_the_starting_selection() {
    let page = sample(2, false);
    assert_eq!(page.pending(), [0, 1, 3]);
    assert_eq!(sample(1, false).pending(), [0, 2, 3]);
    assert!(page.agrees(&sample(2, false)));
    assert!(!page.agrees(&sample(2, true)));
    assert!(!page.agrees(&sample(3, false)));
}

#[test]
fn both_the_selection_and_the_detail_must_change() {
    let page = sample(0, false);
    assert!(matches!(page.advanced(&sample(2, false), 2), Ok(false)));
    assert!(matches!(page.advanced(&sample(0, true), 2), Ok(false)));
    assert!(matches!(page.advanced(&sample(2, true), 2), Ok(true)));
    assert!(page.advanced(&sample(3, true), 2).is_err());
}

#[test]
fn scrolling_reordering_or_losing_a_candidate_interrupts_the_pass() {
    let page = sample(0, false);
    let mut scrolled = sample(2, true);
    for tile in &mut scrolled.grid.squares {
        tile.y += 5;
    }
    assert!(page.advanced(&scrolled, 2).is_err());
    let mut replaced = sample(2, true);
    replaced.grid.squares.swap(1, 2);
    assert!(page.advanced(&replaced, 2).is_err());
    let mut missing = sample(2, true);
    missing.grid.squares.remove(1);
    assert!(page.advanced(&missing, 2).is_err());
}
