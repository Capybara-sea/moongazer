// SPDX-License-Identifier: MIT

#[cfg(windows)]
mod inventory;

#[cfg(windows)]
mod windows_cli {
    use std::collections::BTreeMap;
    use std::fs::File;
    use std::io::{self, BufWriter, Read, Write};
    use std::process::ExitCode;
    use std::thread;
    use std::time::{Duration, Instant};

    use moongazer_ipc::api::{ArtifactQuery, Command, MAX_MESSAGE, Reply, Section};
    use moongazer_ipc::{client, pipe};
    use serde::Deserialize;
    use serde_json::json;

    use super::inventory::{self, ARTIFACTS_USAGE, CHARACTERS_USAGE, WEAPONS_USAGE};

    const CONTROL_USAGE: &str = "moongazer-cli start|status|stop";
    const SYNC_START_USAGE: &str =
        "moongazer-cli sync start --uid UID [--timeout SECONDS] [--authorize] [--compatible]";
    const SYNC_WAIT_USAGE: &str = "moongazer-cli sync wait --session ID [--timeout SECONDS]";
    const SYNC_STOP_USAGE: &str = "moongazer-cli sync stop --session ID";
    const SNAPSHOT_USAGE: &str = "moongazer-cli snapshot --uid UID --section materials|characters|weapons|artifacts [--max-age SECONDS]";
    const IMPORT_USAGE: &str = "moongazer-cli import --uid UID --file LEYLINE.json";
    const MATERIALS_USAGE: &str = "moongazer-cli materials --uid UID [KEY] [--max-age SECONDS]";

    const HELP: &str = "Moongazer command-line client

Usage: moongazer-cli <COMMAND>

Commands:
  start       Start Core in the background
  status      Show Core status (JSON)
  stop        Shut down Core
  sync        Start, wait for, or stop a capture session
  import      Import a Leyline snapshot
  snapshot    Print a snapshot section as JSON
  materials   Print materials as TSV, or print the count for one key
  characters  Print characters as TSV
  weapons     Print weapons as TSV
  artifacts   Print artifacts as TSV
  help        Show help for a command

Options:
  -h, --help  Print help

Run 'moongazer-cli <COMMAND> --help' for command usage.
";

    const SYNC_HELP: &str = "Manage a capture session

Usage: moongazer-cli sync <COMMAND>

Commands:
  start  Start a capture or wait for the next login through an active capture
  wait   Wait until the snapshot is saved
  stop   Cancel a capture session

Options:
  -h, --help  Print help
";

    fn print_help(args: &[String], mut output: impl Write) -> Option<io::Result<()>> {
        let path = match args {
            [command, rest @ ..] if command == "help" => rest,
            _ => match args.split_last() {
                Some((flag, path)) if matches!(flag.as_str(), "-h" | "--help") => path,
                _ => return None,
            },
        };
        let usage = match path {
            [] => return Some(output.write_all(HELP.as_bytes())),
            [command] => match command.as_str() {
                "start" => "moongazer-cli start",
                "status" => "moongazer-cli status",
                "stop" => "moongazer-cli stop",
                "sync" => return Some(output.write_all(SYNC_HELP.as_bytes())),
                "import" => IMPORT_USAGE,
                "snapshot" => SNAPSHOT_USAGE,
                "materials" => MATERIALS_USAGE,
                "characters" => CHARACTERS_USAGE,
                "weapons" => WEAPONS_USAGE,
                "artifacts" => ARTIFACTS_USAGE,
                _ => return None,
            },
            [command, subcommand] if command == "sync" => match subcommand.as_str() {
                "start" => SYNC_START_USAGE,
                "wait" => SYNC_WAIT_USAGE,
                "stop" => SYNC_STOP_USAGE,
                _ => return None,
            },
            _ => return None,
        };
        Some(writeln!(
            output,
            "Usage: {usage}\n\nOptions:\n  -h, --help  Print help"
        ))
    }

    fn wait(name: &str, session: &str, timeout: u32, until_ready: bool) -> Reply {
        let deadline = Instant::now() + Duration::from_secs(timeout.into());
        loop {
            let reply = client::send(
                name,
                Command::SyncStatus {
                    session: session.to_owned(),
                },
            );
            if reply.status != "ok" {
                return reply;
            }
            match reply.data["state"].as_str() {
                Some("waiting_for_login") if until_ready => return reply,
                Some("saved") if !until_ready => return reply,
                Some("saved") => return Reply::new("session_already_completed", reply.data),
                Some("waiting_for_login" | "starting" | "stopping") => {}
                Some(code) => {
                    let status = code.to_owned();
                    return Reply { status, ..reply };
                }
                None => return Reply::code("invalid_response"),
            }
            if Instant::now() >= deadline {
                return Reply::new("wait_timeout", reply.data);
            }
            thread::sleep(Duration::from_millis(150));
        }
    }

    pub(super) fn take(args: &mut Vec<String>, name: &str) -> Result<Option<String>, ()> {
        let Some(index) = args.iter().position(|arg| arg == name) else {
            return Ok(None);
        };
        if args.get(index + 1).is_none_or(|arg| arg.starts_with("--")) {
            return Err(());
        }
        args.remove(index);
        Ok(Some(args.remove(index)))
    }

    fn flag(args: &mut Vec<String>, name: &str) -> bool {
        args.iter()
            .position(|arg| arg == name)
            .map(|index| args.remove(index))
            .is_some()
    }

    pub(super) fn value<T: std::str::FromStr>(
        args: &mut Vec<String>,
        name: &str,
    ) -> Result<Option<T>, ()> {
        take(args, name)?
            .map(|value| value.parse().map_err(|_| ()))
            .transpose()
    }

    fn command(name: &str, mut args: Vec<String>) -> Result<Reply, ()> {
        if args.is_empty() {
            return Err(());
        }
        let action = args.remove(0);
        let no_extra = |args: &[String]| if args.is_empty() { Ok(()) } else { Err(()) };
        match action.as_str() {
            "start" | "stop" | "status" => {
                no_extra(&args)?;
                Ok(match action.as_str() {
                    "start" => client::start(name, || {
                        Ok(std::env::current_exe()
                            .ok()
                            .map(|exe| exe.with_file_name(client::EXECUTABLE)))
                    }),
                    "stop" => client::stop(name),
                    _ => client::send(name, Command::Status),
                })
            }
            "import" => {
                let uid = value(&mut args, "--uid")?.ok_or(())?;
                let path = take(&mut args, "--file")?.ok_or(())?;
                no_extra(&args)?;
                let mut text = String::new();
                let read = File::open(path)
                    .and_then(|file| file.take(MAX_MESSAGE as u64).read_to_string(&mut text));
                if read.is_err() || text.len() >= MAX_MESSAGE {
                    return Ok(Reply::code("invalid_leyline"));
                }
                let text = text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned();
                Ok(client::send(name, Command::Import { uid, leyline: text }))
            }
            "snapshot" => {
                let uid = value(&mut args, "--uid")?.ok_or(())?;
                let section = match take(&mut args, "--section")?.as_deref() {
                    Some("materials") => Section::Materials,
                    Some("characters") => Section::Characters,
                    Some("weapons") => Section::Weapons,
                    Some("artifacts") => Section::Artifacts,
                    _ => return Err(()),
                };
                let max_age = value(&mut args, "--max-age")?;
                no_extra(&args)?;
                Ok(client::send(
                    name,
                    Command::Snapshot {
                        uid,
                        section,
                        max_age,
                        artifact_query: None,
                    },
                ))
            }
            "sync" if !args.is_empty() => {
                let sub = args.remove(0);
                let timeout: Option<u32> = value(&mut args, "--timeout")?;
                if timeout.is_some_and(|n| !(10..=900).contains(&n)) {
                    return Err(());
                }
                match sub.as_str() {
                    "start" => {
                        let uid = value(&mut args, "--uid")?.ok_or(())?;
                        let authorize = flag(&mut args, "--authorize");
                        let compatible = flag(&mut args, "--compatible");
                        no_extra(&args)?;
                        let timeout = timeout.unwrap_or(120);
                        let reply = client::send(
                            name,
                            Command::SyncStart {
                                uid,
                                timeout,
                                authorize,
                                compatible,
                            },
                        );
                        if reply.status != "ok" {
                            return Ok(reply);
                        }
                        let session = reply.data["session"].as_str().ok_or(())?;
                        Ok(wait(
                            name,
                            session,
                            if authorize { timeout } else { timeout.min(30) },
                            true,
                        ))
                    }
                    "wait" | "stop" => {
                        let session = take(&mut args, "--session")?.ok_or(())?;
                        no_extra(&args)?;
                        Ok(if sub == "wait" {
                            wait(name, &session, timeout.unwrap_or(120), false)
                        } else {
                            client::send(name, Command::SyncStop { session })
                        })
                    }
                    _ => Err(()),
                }
            }
            _ => Err(()),
        }
    }

    pub(super) fn snapshot_reply(
        uid: u64,
        section: Section,
        max_age: Option<u64>,
        artifact_query: Option<ArtifactQuery>,
    ) -> Result<Reply, String> {
        let name = pipe::name().map_err(|_| "identity_unavailable")?;
        let reply = client::send(
            &name,
            Command::Snapshot {
                uid,
                section,
                max_age,
                artifact_query,
            },
        );
        if reply.status != "ok" {
            return Err(reply.status);
        }
        Ok(reply)
    }

    fn materials(mut args: Vec<String>, mut output: impl Write) -> Result<(), String> {
        let uid = value(&mut args, "--uid")
            .map_err(|_| "invalid_arguments")?
            .ok_or("invalid_arguments")?;
        let max_age = value(&mut args, "--max-age").map_err(|_| "invalid_arguments")?;
        let key = match args.as_slice() {
            [] => None,
            [key] if !key.is_empty() && !key.starts_with('-') => Some(key),
            _ => return Err("invalid_arguments".into()),
        };
        let reply = snapshot_reply(uid, Section::Materials, max_age, None)?;
        let data = reply.data.get("data").ok_or("invalid_response")?;
        if data.is_null() {
            return Err("materials_unobserved".into());
        }
        let rows = BTreeMap::<String, u64>::deserialize(data).map_err(|_| "invalid_response")?;
        if let Some(key) = key {
            let count = rows.get(key).ok_or("material_not_found")?;
            writeln!(output, "{count}").map_err(|_| "output_error")?;
            return output.flush().map_err(|_| "output_error".into());
        }
        if rows
            .keys()
            .any(|key| key.is_empty() || key.chars().any(char::is_control))
        {
            return Err("invalid_response".into());
        }
        for (key, count) in rows {
            writeln!(output, "{key}\t{count}").map_err(|_| "output_error")?;
        }
        output.flush().map_err(|_| "output_error")?;
        Ok(())
    }

    fn exit_code(status: &str) -> ExitCode {
        ExitCode::from(match status {
            "ok" => 0,
            "invalid_arguments" | "invalid_uid" | "ambiguous_name" => 2,
            "core_offline" => 3,
            "snapshot_missing" => 4,
            "snapshot_stale" => 5,
            "wait_timeout" | "sync_timeout" | "stop_timeout" => 6,
            "uid_mismatch" => 7,
            "pack_unavailable" | "authorization_required" => 8,
            _ => 1,
        })
    }

    pub fn run() -> ExitCode {
        let mut args = std::env::args().skip(1).collect::<Vec<_>>();
        if let Some(result) = print_help(&args, io::stdout().lock()) {
            return if result.is_ok() {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            };
        }
        let shell_command = match args.first().map(String::as_str) {
            Some("materials") => Some((Section::Materials, MATERIALS_USAGE)),
            Some("artifacts") => Some((Section::Artifacts, ARTIFACTS_USAGE)),
            Some("characters") => Some((Section::Characters, CHARACTERS_USAGE)),
            Some("weapons") => Some((Section::Weapons, WEAPONS_USAGE)),
            _ => None,
        };
        if let Some((section, usage)) = shell_command {
            let action = args.remove(0);
            let output = BufWriter::new(io::stdout().lock());
            let result = match section {
                Section::Materials => materials(args, output),
                _ => inventory::run(section, args, output),
            };
            return match result {
                Ok(()) => ExitCode::SUCCESS,
                Err(status) => {
                    eprintln!("moongazer-cli {action}: {status}");
                    if status == "invalid_arguments" {
                        eprintln!("Usage: {usage}");
                    }
                    exit_code(&status)
                }
            };
        }
        let usage = || {
            json!({"usage":format!(
                "{CONTROL_USAGE}\n{SYNC_START_USAGE}\n{SYNC_WAIT_USAGE}\n{SYNC_STOP_USAGE}\n{SNAPSHOT_USAGE}\n{IMPORT_USAGE}\n{MATERIALS_USAGE}\n{ARTIFACTS_USAGE}\n{CHARACTERS_USAGE}\n{WEAPONS_USAGE}"
            )})
        };
        let reply = match pipe::name() {
            Ok(name) => {
                command(&name, args).unwrap_or_else(|_| Reply::new("invalid_arguments", usage()))
            }
            Err(_) => Reply::code("identity_unavailable"),
        };
        let mut output = io::stdout().lock();
        if serde_json::to_writer(&mut output, &reply).is_err() || output.write_all(b"\n").is_err() {
            return ExitCode::from(1);
        }
        exit_code(&reply.status)
    }
}

#[cfg(windows)]
fn main() -> std::process::ExitCode {
    windows_cli::run()
}

#[cfg(not(windows))]
fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(2)
}
