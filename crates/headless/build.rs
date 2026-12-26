// SPDX-License-Identifier: MIT

fn main() {
    let lock = include_str!("../../Cargo.lock");
    let upstream = lock
        .split("[[package]]")
        .find(|package| package.contains("name = \"teyvatme-core\""))
        .and_then(|package| package.split("source = \"").nth(1))
        .and_then(|source| source.split('"').next())
        .expect("Cargo.lock must record the decoding version");
    println!("cargo:rerun-if-changed=../../Cargo.lock");
    println!("cargo:rustc-env=CAPTURE_UPSTREAM={upstream}");
    println!("cargo:rustc-check-cfg=cfg(capture_pack)");
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bin=moongazer-core=/DEPENDENTLOADFLAG:0x800");
    }
}
