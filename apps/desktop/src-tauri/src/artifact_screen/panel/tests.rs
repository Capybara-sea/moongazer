// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::*;

pub(super) fn words() -> Vocabulary {
    Vocabulary {
        pieces: vec![],
        rolls: vec![],
        characters: vec!["Test".into(), "Tester".into()],
        slots: vec!["Flower".into(), "Plume".into(), "Sands".into()],
        sets: vec!["Sample".into(), "Other".into()],
        mains: vec![("HP".into(), false, vec![0]), ("HP".into(), true, vec![2])],
        stats: vec![
            ["ATK".into(), "20".into()],
            ["ATK".into(), "2".into()],
            ["CRIT DMG".into(), "21.8%".into()],
        ],
    }
}

pub(super) fn line(text: &str, x: f32) -> Line {
    Line {
        text: text.to_owned(),
        x,
        y: 0.1,
    }
}

#[test]
fn salvage_is_never_an_equipment_list_or_character_page() {
    for header in [
        "Salvage Artifacts",
        "Artifact / Salvage",
        "Discard Artifacts",
        "\u{5723}\u{9057}\u{7269}\u{5f03}\u{7f6e}",
        "\u{5723}\u{9057}\u{7269} \u{00b7} \u{5206}\u{89e3}",
        "\u{5723}\u{9057}\u{7269}\u{5206}\u{89e3}",
    ] {
        let mut action = line("Switch", 0.85);
        action.y = 0.94;
        let panel = read(
            &[
                line(header, 0.1),
                line("Flower", 0.78),
                line("HP 717", 0.78),
                line("ATK+20", 0.78),
                line("Sample", 0.78),
                line("CRIT DMG+21.8%", 0.78),
                action,
            ],
            &words(),
        );
        assert!(panel.view == View::Salvage);
        assert!(!panel.list && panel.character.is_none());
        assert!(panel.slot.is_some() && panel.main.is_some() && panel.set.is_some());
        assert_eq!(panel.stats, [0]);
    }
}

#[test]
#[ignore = "requires a local 16:9 BGRA salvage frame and Chinese OCR vocabulary"]
fn salvage_detail() -> anyhow::Result<()> {
    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_SALVAGE")?)?;
    let words: Vocabulary =
        serde_json::from_slice(&std::fs::read(std::env::var("MOONGAZER_TEST_WORDS")?)?)?;
    let unit = (pixels.len() / (16 * 9 * 4)).isqrt();
    anyhow::ensure!(unit >= 50 && pixels.len() == unit * unit * 16 * 9 * 4);
    let frame = Frame {
        pixels,
        width: unit * 16,
        height: unit * 9,
    };
    anyhow::ensure!(salvage_header(&frame, false), "missing isolated page title");
    anyhow::ensure!(
        standby::probe(&frame, &words, false).is_ok_and(|p| p.is_none()),
        "standby missed salvage"
    );
    let panel =
        recognize_panel(&frame, &words, false, false).map_err(|_| anyhow::anyhow!("OCR failed"))?;
    anyhow::ensure!(
        panel.view == View::Salvage
            && !panel.list
            && panel.slot.is_some()
            && panel.main.is_some()
            && panel.set.is_some()
            && panel.stats.len() == 4,
        "salvage {} slot {} main {} set {} rolls {}",
        panel.view == View::Salvage,
        panel.slot.is_some(),
        panel.main.is_some(),
        panel.set.is_some(),
        panel.stats.len()
    );
    Ok(())
}

#[test]
fn only_the_detail_panel_contributes_values() {
    let lines = [
        line("Cryo / Tester", 0.2),
        line("+12", 0.1),
        line("Other", 0.45),
        line("Flower", 0.76),
        line("HP", 0.8),
        line("4780", 0.74),
        line("+20", 0.8),
        line("ATK + 20", 0.8),
        line("CRIT DMG +21.8%", 0.82),
        line("Sample (2)", 0.8),
    ];
    let panel = read(&lines, &words());
    assert_eq!(panel.character, Some(1));
    assert_eq!(panel.set, Some(0));
    assert_eq!(panel.slot, Some(0));
    assert_eq!(panel.main, Some(0));
    assert_eq!(panel.stats, [0, 2]);
}

#[test]
fn ignores_unrelated_names_outside_the_character_header() {
    let mut words = words();
    words.characters = vec![
        "\u{89d2}\u{8272}".into(),
        "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}".into(),
    ];
    for title in [
        "\u{706b}\u{5143}\u{7d20} \u{ff0f} \u{6d4b}\u{8bd5}\u{89d2}\u{8272}",
        "\u{706b}\u{5143}\u{7d20}\u{6d4b}\u{8bd5}\u{89d2}\u{8272}",
        "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}",
        " / \u{6d4b} \u{8bd5} \u{89d2} \u{8272} ",
    ] {
        let panel = read(
            &[
                line(title, 0.18),
                line("\u{89d2}\u{8272}\u{5df2}\u{88c5}\u{5907}", 0.8),
            ],
            &words,
        );
        assert!(panel.character == Some(1) && panel.view == View::Character);
    }
    let list = read(
        &[
            line("\u{5723}\u{9057}\u{7269}", 0.12),
            line("\u{89d2}\u{8272}", 0.8),
            line("Flower", 0.7),
        ],
        &words,
    );
    assert!(list.character.is_none() && list.view == View::Artifact);
    let bag = read(
        &[
            line("\u{80cc}\u{5305} / \u{5723}\u{9057}\u{7269}", 0.1),
            line("\u{89d2}\u{8272}", 0.14),
        ],
        &words,
    );
    assert!(bag.character.is_none() && bag.view == View::Inventory);
}

#[test]
fn only_a_single_remove_action_confirms_the_character_on_an_equipped_piece() {
    let at = |label: &str, y: f32| Line {
        y,
        ..line(label, 0.81)
    };
    let slot = || at("Flower", 0.18);
    let badge = || at("Tester\u{5df2}\u{88c5}\u{5907}", 0.87);
    let button = || at("\u{5378}\u{4e0b}", 0.94);
    let sample = read(&[slot(), badge(), button()], &words());
    assert!(sample.list && sample.view == View::Artifact && sample.character == Some(1));
    for label in ["Equipped: Tester", "Equipped by Tester"] {
        let sample = read(&[slot(), at(label, 0.87), at("Remove", 0.94)], &words());
        assert!(sample.list && sample.character == Some(1));
    }
    for action in [
        "Switch",
        "Equip",
        "\u{66f4}\u{6362}",
        "\u{66ff}\u{6362}",
        "",
    ] {
        let sample = read(&[slot(), badge(), at(action, 0.94)], &words());
        assert!(sample.character.is_none());
    }
    for extra in [
        line("Inventory", 0.12),
        at("Equip", 0.93),
        at("Equipped: Test", 0.89),
        at("Confirm", 0.92),
    ] {
        let sample = read(&[slot(), badge(), button(), extra], &words());
        assert!(sample.character.is_none());
    }
    assert!(
        read(&[slot(), button(), at("Tester", 0.87)], &words())
            .character
            .is_none()
    );
    assert!(
        read(&[slot(), button(), at("Equipped: Tester", 0.42)], &words())
            .character
            .is_none()
    );
    let header = read(
        &[
            line("Pyro / Test", 0.18),
            slot(),
            badge(),
            at("Switch", 0.94),
        ],
        &words(),
    );
    assert_eq!(header.character, Some(0));
}

#[test]
fn an_unreadable_header_cannot_be_mistaken_for_a_list() {
    let incomplete = read(
        &[line("\u{5929}\u{8d4b}", 0.08), line("Sample", 0.82)],
        &words(),
    );
    assert!(incomplete.character.is_none() && incomplete.view == View::Character);
    let ambiguous = read(&[line("Tester", 0.16), line("Test", 0.23)], &words());
    assert!(ambiguous.character.is_none() && ambiguous.view == View::Character);
    let unknown = read(&[line("Tester", 0.82)], &words());
    assert!(unknown.character.is_none() && unknown.view == View::Unknown);
    let waiting = read(&[line("Artifact Enhancement", 0.1)], &words());
    assert!(waiting.character.is_none() && waiting.view == View::Artifact);
}

#[test]
fn title_crop_replicates_only_the_top_left_region() {
    let mut frame = Frame {
        pixels: vec![0; 800 * 450 * 4],
        width: 800,
        height: 450,
    };
    frame.pixels[..4].fill(255);
    let result = text_crop(&frame, 0, 38, 13);
    assert_eq!((result.width, result.height), (912, 174));
    assert_eq!(result.pixels.len(), result.width * result.height * 4);
    assert_eq!(
        result
            .pixels
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|px| px[0] == 0)
            .count(),
        9
    );
}

#[test]
#[ignore = "requires a synthetic BGRA fixture and the Chinese Windows OCR language pack"]
fn synthetic_header() -> anyhow::Result<()> {
    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_TITLE")?)?;
    anyhow::ensure!(pixels.len() == 1920 * 1080 * 4);
    let frame = Frame {
        pixels,
        width: 1920,
        height: 1080,
    };
    let mut words = words();
    words.characters = vec![
        "\u{89d2}\u{8272}".into(),
        "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}".into(),
    ];
    let passive = standby::probe(&frame, &words, false)
        .map_err(|_| anyhow::anyhow!("standby OCR failed"))?
        .expect("no artifact details");
    assert!(passive.view == View::Character && passive.character == Some(1));
    let panel =
        recognize_panel(&frame, &words, false, false).map_err(|_| anyhow::anyhow!("OCR failed"))?;
    assert!(panel.character == Some(1) && panel.view == View::Character);
    Ok(())
}

fn goblet() -> Vocabulary {
    let atk = "\u{653b}\u{51fb}\u{529b}";
    Vocabulary {
        pieces: vec![],
        rolls: vec![],
        characters: vec!["\u{6d4b}\u{8bd5}\u{89d2}\u{8272}".into()],
        slots: vec!["\u{7a7a}\u{4e4b}\u{676f}".into()],
        sets: vec!["\u{6d4b}\u{8bd5}\u{5957}\u{88c5}".into()],
        mains: vec![(atk.into(), false, vec![1]), (atk.into(), true, vec![0])],
        stats: vec![
            ["\u{66b4}\u{51fb}\u{7387}".into(), "6.2%".into()],
            [atk.into(), "33".into()],
            ["\u{5143}\u{7d20}\u{7cbe}\u{901a}".into(), "35".into()],
            ["\u{66b4}\u{51fb}\u{4f24}\u{5bb3}".into(), "13.2%".into()],
            [atk.into(), "3".into()],
        ],
    }
}

#[test]
fn the_list_separates_the_percentage_main_stat_from_the_flat_roll() {
    let words = goblet();
    let at = |label: &str, y: f32| Line {
        y,
        ..line(label, 0.82)
    };
    let lines = [
        at(&words.slots[0], 0.17),
        at(&words.mains[1].0, 0.21),
        at("46.6%", 0.21),
        at("+20", 0.29),
        at("\u{b7}\u{66b4}\u{51fb}\u{7387}+6.2%", 0.34),
        at("\u{b7}\u{653b}\u{51fb}\u{529b}\u{5341}33", 0.37),
        at("\u{b7}\u{5143}\u{7d20}\u{7cbe}\u{901a}+35", 0.40),
        at("\u{b7}\u{66b4}\u{51fb}\u{4f24}\u{5bb3}+13.2%", 0.43),
        at(&words.sets[0], 0.47),
        at("\u{653b}\u{51fb}\u{529b}+3", 0.52),
        at(
            "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}\u{5df2}\u{88c5}\u{5907}",
            0.87,
        ),
        at("\u{5378}\u{4e0b}", 0.94),
    ];
    let panel = read(&lines, &words);
    assert!(panel.list && panel.character == Some(0));
    assert_eq!(panel.detail(), (Some(0), Some(1), &[0, 1, 2, 3][..]));
}

#[test]
#[ignore = "requires a synthetic 16:9 BGRA list and a Chinese Windows OCR language pack"]
fn synthetic_goblet() -> anyhow::Result<()> {
    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_GOBLET")?)?;
    let unit = (pixels.len() / (16 * 9 * 4)).isqrt();
    anyhow::ensure!(unit >= 50 && pixels.len() == unit * unit * 16 * 9 * 4);
    let frame = Frame {
        pixels,
        width: unit * 16,
        height: unit * 9,
    };
    anyhow::ensure!(
        standby::probe(&frame, &goblet(), false).is_ok_and(|p| p.is_none()),
        "standby missed the list"
    );
    let panel = recognize_panel(&frame, &goblet(), false, false)
        .map_err(|_| anyhow::anyhow!("OCR failed"))?;
    anyhow::ensure!(
        panel.list
            && panel.character == Some(0)
            && panel.slot == Some(0)
            && panel.main == Some(1)
            && panel.set == Some(0)
            && panel.stats == [0, 1, 2, 3],
        "list {} character {} slot {} main {} set {} rolls {}",
        panel.list,
        panel.character.is_some(),
        panel.slot.is_some(),
        panel.main == Some(1),
        panel.set.is_some(),
        panel.stats.len()
    );
    Ok(())
}

#[test]
fn reads_the_main_stat_unit_and_signed_substats_independently_of_levels() {
    for number in ["HP 717", "HP 4,780"] {
        for badge in ["+0", "+20", ""] {
            let lines = [
                line(number, 0.8),
                line(badge, 0.8),
                line("ATK \u{5341} 20", 0.8),
            ];
            let panel = read(&lines, &words());
            assert_eq!(panel.main, Some(0));
            assert_eq!(panel.stats, [0]);
        }
    }
    assert_eq!(read(&[line("HP 46.6%", 0.8)], &words()).main, Some(1));
    for label in ["HP +20", "HP 46.6", "HP +5.8%", "HP"] {
        assert!(read(&[line(label, 0.8)], &words()).main.is_none());
    }
    let ambiguous = read(&[line("HP 717", 0.8), line("HP 46.6%", 0.8)], &words());
    assert!(ambiguous.main.is_none());
}

#[test]
fn standalone_main_label_requires_a_compatible_slot() {
    assert_eq!(
        read(&[line("Sands", 0.8), line("HP", 0.8)], &words()).main,
        Some(1)
    );
    assert_eq!(
        read(&[line("Flower", 0.8), line("HP", 0.8)], &words()).main,
        Some(0)
    );
    for label in ["HP +20", "ATK +20", ""] {
        assert!(
            read(&[line("Sands", 0.8), line(label, 0.8)], &words())
                .main
                .is_none()
        );
    }
}

#[test]
fn only_character_artifact_actions_identify_the_list() {
    let action = |text: &str| Line {
        y: 0.93,
        ..line(text, 0.78)
    };
    for label in [
        "Equip",
        "Switch",
        "Remove",
        "\u{5378}\u{4e0b}",
        "\u{66f4}\u{6362}",
        "\u{66ff}\u{6362}",
    ] {
        let panel = read(&[line("Flower", 0.7), action(label)], &words());
        assert!(panel.list);
    }
    for label in [
        "Enhance",
        "Auto Add",
        "\u{5f3a}\u{5316}",
        "\u{786e}\u{8ba4}",
        "",
    ] {
        assert!(!read(&[line("Flower", 0.7), action(label)], &words()).list);
    }
    for extra in [
        line("Inventory", 0.1),
        line("Artifact Enhancement", 0.1),
        line("\u{5723}\u{9057}\u{7269}\u{5f3a}\u{5316}", 0.1),
        line("Talents", 0.1),
        action("Confirm"),
        action("Equip"),
    ] {
        let panel = read(&[line("Flower", 0.7), action("Switch"), extra], &words());
        assert!(!panel.list);
    }
    assert!(!read(&[line("Flower", 0.7), line("Equip", 0.8)], &words()).list);
    assert!(!read(&[action("Equip")], &words()).list);
}

#[test]
fn a_partial_grid_can_explain_a_missing_action_without_permitting_input() {
    let mut panel = read(&[line("Flower", 0.85)], &words());
    assert!(!panel.list && !panel.can_preview());
    panel.grid = vec![[0.0; 4]; 2];
    assert!(!panel.list && panel.can_preview());
    for view in [View::Inventory, View::Character, View::Unknown] {
        panel.view = view;
        assert!(!panel.can_preview());
    }
}

#[test]
fn conflicting_labels_are_unknown() {
    let lines = [
        line("Tester", 0.2),
        line("Test", 0.2),
        line("Sample", 0.8),
        line("Other", 0.8),
        line("+16", 0.8),
        line("+20", 0.8),
    ];
    let panel = read(&lines, &words());
    assert!(panel.character.is_none() && panel.set.is_none() && panel.main.is_none());
    assert!(panel.stats.is_empty());
}

#[test]
fn reads_decimal_substats_and_excludes_set_bonuses() {
    let lines = [
        line("Flower", 0.8),
        line("HP", 0.8),
        line("CRIT DMG \u{5341}\u{ff12}\u{ff11}.\u{ff18}", 0.8),
        line("ATK +20", 0.8),
        line("Sample (2)", 0.8),
        line("ATK +2", 0.8),
    ];
    assert_eq!(read(&lines, &words()).stats, [0, 2]);
    for value in ["21", "21.9", "21.80", "218%", "21/8", "21.8/"] {
        let panel = read(&[line(&format!("CRIT DMG +{value}"), 0.8)], &words());
        assert!(panel.stats.is_empty());
    }
}

#[test]
fn misread_bullets_do_not_join_the_previous_number() {
    for bullet in [",", ".", "\u{b7}", "\u{2022}", "\u{ff0c}"] {
        let lines = [
            line("ATK +20", 0.8),
            line(&format!("{bullet}CRIT DMG +21.8%"), 0.8),
            line(&format!("{bullet}Sample"), 0.8),
        ];
        assert_eq!(read(&lines, &words()).stats, [0, 2]);
    }
    for suffix in [",5%", ".5%", "/0", "0"] {
        let lines = [line("ATK +20", 0.8), line(suffix, 0.8)];
        assert!(read(&lines, &words()).stats.is_empty());
    }
    let rows = [
        line("ATK +20\u{b7}", 0.78),
        line("CRIT DMG +21.8%\u{ff0e}", 0.78),
    ];
    assert_eq!(read(&rows, &words()).stats, [0, 2]);
    assert!(
        read(&[line("ATK +20\u{b7}5%", 0.78)], &words())
            .stats
            .is_empty()
    );
}

#[test]
fn a_recovered_slot_still_requires_a_single_action_and_an_unambiguous_header() {
    let action = |text| Line {
        y: 0.93,
        ..line(text, 0.78)
    };
    let read_slot = |lines: &[Line]| read_detail(lines, &words(), Some(0));
    assert!(read_slot(&[action("Switch")]).list);
    assert!(!read_slot(&[action("Enhance")]).list);
    assert!(!read_slot(&[line("Inventory", 0.12), action("Equip")]).list);
    assert!(!read_slot(&[line("Talents", 0.12), action("Equip")]).list);
    assert!(!read_slot(&[action("Switch"), action("Remove")]).list);
    assert!(!read_slot(&[line("Flower", 0.72), line("Plume", 0.8), action("Equip")]).list);
}

#[test]
fn same_frame_crops_can_supply_different_rows_but_not_conflicting_values() {
    let mut words = words();
    words
        .stats
        .extend([["DEF".into(), "28".into()], ["ATK".into(), "5.8%".into()]]);
    let first = || {
        read(
            &[
                line("Flower", 0.8),
                line("ATK +20", 0.8),
                line("DEF +28", 0.8),
            ],
            &words,
        )
    };
    let mut panel = first();
    let crop = read(
        &[
            line("CRIT DMG +21.8%", 0.8),
            line("DEF +28", 0.8),
            line("ATK +5.8%", 0.8),
        ],
        &words,
    );
    merge_detail(&mut panel, crop, &words);
    assert_eq!(panel.stats, [0, 2, 3, 4]);
    for text in ["ATK +2", "Plume"] {
        let mut panel = first();
        let crop = read(&[line(text, 0.8), line("CRIT DMG +21.8%", 0.8)], &words);
        merge_detail(&mut panel, crop, &words);
        assert!(panel.stats.is_empty());
    }
}

#[test]
fn a_detail_retry_can_restore_a_slot_but_never_grants_list_access() {
    let words = words();
    let mut panel = read(
        &[
            line("HP 717", 0.8),
            line("ATK +20", 0.8),
            line("Sample", 0.8),
        ],
        &words,
    );
    assert!(panel.view == View::Artifact && panel.slot.is_none() && panel.needs_detail());
    let extra = read(&[line("Flower", 0.8), line("CRIT DMG +21.8%", 0.8)], &words);
    merge_detail(&mut panel, extra, &words);
    assert_eq!(panel.slot, Some(0));
    assert_eq!(panel.main, Some(0));
    assert_eq!(panel.stats, [0, 2]);
    assert!(!panel.list);

    let mut other = read(&[line("HP 46.6%", 0.8), line("ATK +20", 0.8)], &words);
    merge_detail(&mut other, read(&[line("Flower", 0.8)], &words), &words);
    assert!(other.main.is_none() && other.stats.is_empty() && !other.list);
}

#[test]
fn detail_crop_enlarges_text_at_1440p() {
    let frame = Frame {
        pixels: vec![0; 2560 * 1440 * 4],
        width: 2560,
        height: 1440,
    };
    let crop = text_crop(&frame, 64, 100, 76);
    assert_eq!((crop.width, crop.height), (1844, 2188));
}
