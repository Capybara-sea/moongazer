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

#[test]
fn invalid_arguments_go_to_stderr_unless_snapshot_requests_json()
-> Result<(), Box<dyn std::error::Error>> {
    let cli = env!("CARGO_BIN_EXE_moongazer-cli");
    let control = Command::new(cli).args(["status", "--unused"]).output()?;
    assert_eq!(control.status.code(), Some(2));
    assert!(control.stdout.is_empty());
    assert!(String::from_utf8(control.stderr)?.contains("moongazer-cli status: invalid_arguments"));

    let snapshot = Command::new(cli).arg("snapshot").output()?;
    assert_eq!(snapshot.status.code(), Some(2));
    assert!(snapshot.stdout.is_empty());
    assert!(String::from_utf8(snapshot.stderr)?.contains("moongazer-cli snapshot: invalid_arguments"));

    let json_snapshot = Command::new(cli).args(["snapshot", "--json"]).output()?;
    assert_eq!(json_snapshot.status.code(), Some(2));
    assert!(json_snapshot.stderr.is_empty());
    let reply: moongazer_ipc::api::Reply = serde_json::from_slice(&json_snapshot.stdout)?;
    assert_eq!(reply.status, "invalid_arguments");
    Ok(())
}
