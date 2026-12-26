// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::*;

#[test]
#[ignore = "requires a synthetic BGRA fixture and the Chinese Windows OCR language pack"]
fn synthetic_drive_disc() -> anyhow::Result<()> {
    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_DISC")?)?;
    anyhow::ensure!(pixels.len() == 2560 * 1440 * 4);
    let frame = Frame {
        pixels,
        width: 2560,
        height: 1440,
    };
    let words = Vocabulary {
        sets: vec!["\u{6d4b}\u{8bd5}\u{5957}\u{88c5}".into()],
        labels: vec![
            "\u{653b}\u{51fb}\u{529b}".into(),
            "\u{66b4}\u{51fb}\u{7387}".into(),
            "\u{9632}\u{5fa1}\u{529b}".into(),
            "\u{66b4}\u{51fb}\u{4f24}\u{5bb3}".into(),
            "\u{751f}\u{547d}\u{503c}".into(),
        ],
        ..Vocabulary::default()
    };
    let panel = read(&frame, &words, false).map_err(|_| anyhow::anyhow!("OCR failed"))?;
    assert!(panel.view == View::Disc);
    assert!(panel.set == Some(0) && panel.slot == Some(4));
    assert!(panel.level == Some(12) && panel.cap == Some(15));
    assert!(panel.main.is_some_and(|s| s.percent && s.value == 26.0));
    assert_eq!(panel.stats.len(), 4);
    assert!(panel.stats[0].value == 4.8 && panel.stats[2].value == 19.2);
    assert!(panel.action == Action::Equipped);
    Ok(())
}

fn line(x: f32, y: f32, text: &str) -> Line {
    Line {
        x,
        y,
        text: text.into(),
    }
}

fn words() -> Vocabulary {
    Vocabulary {
        sets: vec!["Test Album".into(), "B".into()],
        agents: vec!["Example".into()],
        labels: vec!["HP".into(), "CRIT Rate".into(), "ATK".into()],
        icons: vec![],
    }
}

fn detail() -> Vec<Line> {
    vec![
        line(0.36, 0.133, "Test Album [5]"),
        line(0.37, 0.183, "LV. 12/15"),
        line(0.35, 0.272, "ATK"),
        line(0.49, 0.272, "26%"),
        line(0.49, 0.36, "4.8%"),
        line(0.35, 0.36, "CRIT Rate +1"),
        line(0.39, 0.409, "HP 112"),
        line(0.37, 0.455, "? +2"),
        line(0.49, 0.457, "45"),
        line(0.36, 0.505, "ATK +1"),
        line(0.49, 0.505, "38"),
        line(0.36, 0.589, "Test Album"),
        line(0.07, 0.241, "LV. 0"),
        line(0.64, 0.953, "Unequip All"),
        line(0.645, 0.372, "Lv. 15/15"),
        line(0.865, 0.578, "Lv. 15/15"),
    ]
}

#[test]
fn partial_details_fall_back_to_the_full_frame() {
    let mut panel = interpret(detail(), &words(), [None; 6], Some(5));
    assert!(panel.complete_detail());
    panel.stats.pop();
    assert!(!panel.complete_detail());
    panel.level = Some(0);
    assert!(!panel.complete_detail());
    panel.stats[2].label = Some(2);
    assert!(panel.complete_detail());
    panel.set = None;
    assert!(!panel.complete_detail());
}

#[test]
fn pairs_by_row_and_ignores_the_upgrade_annotation_and_adjacent_levels() {
    let mut lines = detail();
    lines.push(line(0.78, 0.953, "Unequip"));
    let panel = interpret(lines, &words(), [None; 6], Some(5));
    assert!(panel.view == View::Disc && panel.action == Action::Equipped);
    assert!(panel.slot == Some(5) && panel.level == Some(12) && panel.cap == Some(15));
    assert!(panel.set == Some(0) && panel.main.is_some_and(|m| m.percent && m.label == Some(2)));
    assert_eq!(panel.stats.len(), 4);
    assert!(
        panel.stats[0].value == 4.8 && panel.stats[0].percent && panel.stats[0].label == Some(1)
    );
    assert!(panel.stats[2].label.is_none() && panel.stats[2].value == 45.0);
    assert!(panel.stats[3].value == 38.0 && !panel.stats[3].percent);
}

#[test]
fn an_unknown_action_and_a_conflicting_slot_do_not_confirm_a_wearer() {
    let mut lines = detail();
    let p = interpret(detail(), &words(), [None; 6], Some(3));
    assert!(p.slot.is_none() && p.action == Action::Unknown);
    lines.push(line(0.77, 0.953, "Switch"));
    assert!(interpret(lines, &words(), [None; 6], None).action == Action::Candidate);
    assert_eq!(level("Lv.151/15"), Some((None, 15)));
    assert_eq!(level("50/60"), None);
}

#[test]
fn the_equipment_screen_and_agent_page_are_separate_contexts() {
    let lines = vec![line(0.6, 0.28, "Example"), line(0.6, 0.43, "LV. 10/60")];
    let p = interpret(lines, &words(), [None; 6], None);
    assert!(p.view == View::Agent && p.agent == Some(0));
    let p = interpret(
        vec![line(0.15, 0.35, "Test Album"), line(0.15, 0.45, "B")],
        &words(),
        [Some(0); 6],
        None,
    );
    assert!(p.view == View::Equipment && p.bonuses.len() == 2 && p.agent.is_none());
    assert!(interpret(vec![], &words(), [None; 6], None).view == View::Unknown);
}
