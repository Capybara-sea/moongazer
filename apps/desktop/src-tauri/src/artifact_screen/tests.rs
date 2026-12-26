// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use super::*;

fn fixture() -> (Target, Vec<Line>) {
    let target = Target {
        character: "Test".into(),
        slot: "Flower".into(),
        set: "Sample".into(),
        main: ["HP".into(), "4780".into()],
        substats: [
            ("ATK", "20"),
            ("CRIT Rate", "7.4%"),
            ("DEF", "39"),
            ("CRIT DMG", "21.8%"),
        ]
        .map(|(k, v)| [k.into(), v.into()])
        .to_vec(),
    };
    let lines = [
        "Cryo / Test",
        "Flower",
        "HP",
        "4,780",
        "+20",
        "ATK + 20",
        "CRIT Rate + 7.4%",
        "DEF +39",
        "CRIT DMG +21.8%",
        "Sample (2)",
        "Equip",
    ]
    .iter()
    .enumerate()
    .map(|(i, text)| Line {
        text: (*text).to_owned(),
        x: if i == 0 { 0.1 } else { 0.8 },
        y: if i == 10 { 0.93 } else { 0.1 + i as f32 * 0.06 },
    })
    .collect();
    (target, lines)
}

#[test]
fn a_review_expires_and_is_bound_to_one_item_language_and_login() {
    let mut scan = Review {
        target: fixture().0,
        at: Instant::now(),
        login: 1,
        index: 0,
        english: true,
        point: (0.8, 0.93),
        pid: 1,
    };
    let mut targets = [fixture().0];
    assert!(scan.check(&targets, 0, Some(1), true).is_ok());
    assert!(scan.check(&targets, 0, None, true).is_err());
    assert!(scan.check(&targets, 0, Some(2), true).is_err());
    assert!(scan.check(&targets, 1, Some(1), true).is_err());
    assert!(scan.check(&targets, 0, Some(1), false).is_err());
    targets[0].substats.pop();
    assert!(scan.check(&targets, 0, Some(1), true).is_err());
    targets[0] = fixture().0;
    scan.at -= Duration::from_secs(61);
    assert!(scan.check(&targets, 0, Some(1), true).is_err());
}

#[test]
fn requires_unique_character_piece_and_button() {
    let (target, mut lines) = fixture();
    let targets = [target];
    let (result, point) = inspect(&lines, &targets);
    assert_eq!(result.status, Match::Ready);
    assert!(point.is_some());
    let (other, _) = fixture();
    assert!(inspect(&lines, &[other, fixture().0]).1.is_none());
    lines[0].x = 0.8;
    assert!(inspect(&lines, &targets).1.is_none());
    lines[0].x = 0.1;
    lines[10].text = "Enhance".into();
    assert!(inspect(&lines, &targets).1.is_none());
}

#[test]
fn inventory_heading_blocks_a_match_in_either_language() {
    for title in ["INVENTORY", "\u{80cc} \u{5305}"] {
        let (target, mut lines) = fixture();
        lines.push(Line {
            text: title.into(),
            x: 0.09,
            y: 0.07,
        });
        let (result, point) = inspect(&lines, &[target]);
        assert_eq!(result.status, Match::Bag);
        assert!(result.index.is_none() && point.is_none());
    }
}

#[test]
fn every_displayed_stat_must_agree_but_a_level_is_not_an_identifier() {
    let (target, lines) = fixture();
    for index in [1, 2, 3, 5, 6, 7, 8, 9] {
        let mut changed = fixture().1;
        changed[index].text = "unreadable".into();
        assert!(inspect(&changed, std::slice::from_ref(&target)).1.is_none());
    }
    let mut extended = lines;
    extended[4].text = "+0".into();
    assert!(
        inspect(&extended, std::slice::from_ref(&target))
            .1
            .is_some()
    );
    extended[5].text = "ATK +200".into();
    assert!(inspect(&extended, &[target]).1.is_none());
}

#[test]
fn handles_decimal_glyphs_without_turning_them_into_flat_values() {
    assert_eq!(clean("+ 7 \u{ff0e} 4 \u{ff05}"), "+7.4%");
    assert_eq!(clean("+21\u{ff0c}8%"), "+21.8%");
    assert_eq!(clean("HP 4,780"), "hp4780");
    assert_eq!(clean("+21.80/0"), "+21.8%");
    assert_ne!(clean("+2,0"), "+20");
}

#[test]
#[ignore = "requires a synthetic BGRA fixture and the Windows OCR language pack"]
fn synthetic_ocr() -> anyhow::Result<()> {
    let file = std::env::var("MOONGAZER_TEST_OCR")?;
    let pixels = std::fs::read(file)?;
    anyhow::ensure!(pixels.len() == 1920 * 1080 * 4);
    let frame = Frame {
        pixels,
        width: 1920,
        height: 1080,
    };
    let lines = artifacts::recognize(&frame, true)?;
    let (mut target, _) = fixture();
    let (output, _) = inspect(&lines, std::slice::from_ref(&target));
    assert_eq!(output.status, Match::Ready);
    target.main[0] = "DEF".into();
    assert!(inspect(&lines, std::slice::from_ref(&target)).1.is_none());
    target.main = ["HP".into(), "4781".into()];
    assert!(inspect(&lines, &[target]).1.is_none());
    Ok(())
}

#[test]
#[ignore = "requires a synthetic BGRA fixture and the Chinese Windows OCR language pack"]
fn synthetic_ocr_chinese() -> anyhow::Result<()> {
    let pixels = std::fs::read(std::env::var("MOONGAZER_TEST_OCR_ZH")?)?;
    anyhow::ensure!(pixels.len() == 1920 * 1080 * 4);
    let frame = Frame {
        pixels,
        width: 1920,
        height: 1080,
    };
    let lines = artifacts::recognize(&frame, false)?;
    let mut target = fixture().0;
    target.character = "\u{6d4b}\u{8bd5}\u{89d2}\u{8272}".into();
    target.slot = "\u{751f}\u{4e4b}\u{82b1}".into();
    target.set = "\u{6d4b}\u{8bd5}\u{5957}\u{88c5}".into();
    target.main[0] = "\u{751f}\u{547d}\u{503c}".into();
    for (pair, name) in target.substats.iter_mut().zip([
        "\u{653b}\u{51fb}\u{529b}",
        "\u{66b4}\u{51fb}\u{7387}",
        "\u{9632}\u{5fa1}\u{529b}",
        "\u{66b4}\u{51fb}\u{4f24}\u{5bb3}",
    ]) {
        pair[0] = name.into();
    }
    let (output, _) = inspect(&lines, &[target]);
    assert_eq!(output.status, Match::Ready);
    Ok(())
}
