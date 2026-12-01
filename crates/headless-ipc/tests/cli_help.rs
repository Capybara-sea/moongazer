// SPDX-License-Identifier: MIT

#![cfg(windows)]

use std::process::Command;

#[test]
fn help_is_plain_text_for_root_and_subcommands() -> Result<(), Box<dyn std::error::Error>> {
    let cli = env!("CARGO_BIN_EXE_moongazer-cli");
    for (args, expected) in [
        (
            &["--help"][..],
            "Moongazer command-line client\n\nUsage: moongazer-cli <COMMAND>",
        ),
        (&["-h"], "Commands:"),
        (&["help", "sync"], "Usage: moongazer-cli sync <COMMAND>"),
        (
            &["sync", "start", "-h"],
            "Usage: moongazer-cli sync start --uid UID",
        ),
        (
            &["artifacts", "--help"],
            "Usage: moongazer-cli artifacts --uid UID",
        ),
        (&["start", "--help"], "Usage: moongazer-cli start"),
    ] {
        let output = Command::new(cli).args(args).output()?;
        assert!(output.status.success(), "{args:?}: {}", output.status);
        assert!(output.stderr.is_empty(), "{args:?}");
        let text = String::from_utf8(output.stdout)?;
        assert!(text.contains(expected), "{args:?}: {text}");
        assert!(text.contains("-h, --help"), "{args:?}: {text}");
        assert!(!text.trim_start().starts_with('{'), "{args:?}: {text}");
    }
    Ok(())
}
