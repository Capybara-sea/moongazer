// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

use std::path::Path;

fn main() {
    // tauri-build embeds icons/icon.ico in the exe but only reruns when
    // tauri.conf.json or the capabilities change, so new icons from
    // `cargo xtask icons` would otherwise keep the old ones in local builds.
    println!("cargo:rerun-if-changed=icons");
    println!("cargo::rustc-check-cfg=cfg(capture_pack)");
    println!("cargo::rustc-check-cfg=cfg(bundled_core)");
    config_values();
    upstream_source();
    capture_pack();
    bundled_core();
    // The exe's own imports load from System32 only, not from the folder it
    // sits in: it also runs elevated, as auto sync's capture mode. Dynamic
    // loads are covered at run time (`win::capture`).
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bin=moongazer=/DEPENDENTLOADFLAG:0x800");
    }
    tauri_build::build();
}

/// The release build carries its Core even when the portable updater swaps only the app exe.
fn bundled_core() {
    const KEY: &str = "MOONGAZER_BUNDLED_CORE";
    println!("cargo:rerun-if-env-changed={KEY}");
    let Some(path) = std::env::var_os(KEY) else {
        return;
    };
    let path = Path::new(&path)
        .canonicalize()
        .expect("finding the bundled Core");
    println!("cargo:rerun-if-changed={}", path.display());
    println!("cargo:rustc-env={KEY}={}", path.display());
    println!("cargo:rustc-cfg=bundled_core");
}

/// Passes on config values as tauri-build reads them: `tauri.conf.json`, with
/// `TAURI_CONFIG` (`tauri build --config`) merged over it. The capture mode
/// starts before Tauri and names its mutex after the identifier; the
/// publisher, which names the installer's registry key, is left out of the
/// config Tauri keeps at run time.
fn config_values() {
    let read = |text: &str, pointer: &str| {
        let config: serde_json::Value = serde_json::from_str(text).ok()?;
        config.pointer(pointer)?.as_str().map(str::to_owned)
    };
    let file = std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json is readable");
    let merged = std::env::var("TAURI_CONFIG").ok();
    for (name, pointer) in [
        ("MOONGAZER_IDENTIFIER", "/identifier"),
        ("MOONGAZER_PUBLISHER", "/bundle/publisher"),
    ] {
        let value = merged
            .as_deref()
            .and_then(|config| read(config, pointer))
            .or_else(|| read(&file, pointer))
            .expect("tauri.conf.json has the value");
        println!("cargo:rustc-env={name}={value}");
    }
}

/// Passes on which upstream source the capture module is linked against: the
/// `source` of teyvatme-core in Cargo.lock, tag and commit. A capture pack
/// built from any other is refused when it is loaded.
fn upstream_source() {
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").expect("Cargo sets CARGO_MANIFEST_DIR");
    let lock = Path::new(&manifest_dir).join("../../../Cargo.lock");
    println!("cargo:rerun-if-changed={}", lock.display());
    let text = std::fs::read_to_string(&lock).expect("the workspace has a Cargo.lock");
    let source = text
        .split("[[package]]")
        .find(|package| package.contains("name = \"teyvatme-core\""))
        .and_then(|package| package.split("source = \"").nth(1))
        .and_then(|rest| rest.split('"').next())
        .expect("Cargo.lock names the source of teyvatme-core");
    println!("cargo:rustc-env=CAPTURE_UPSTREAM={source}");
}

/// Builds the capture pack `cargo xtask pack` wrote into the exe. Without it
/// the build still compiles (as in CI), and auto sync says the pack is
/// missing. A folder that does not exist yet reruns this on every build.
fn capture_pack() {
    let dir = Path::new("capture-pack");
    println!("cargo:rerun-if-changed={}", dir.display());
    if [
        "pack.json",
        "gi.json",
        "game_data.gz",
        "commission-cities.json",
        "commission-rewards.json",
        "formula-items.json",
        "item-names.json",
    ]
    .iter()
    .all(|file| dir.join(file).is_file())
    {
        println!("cargo:rustc-cfg=capture_pack");
    }
}
