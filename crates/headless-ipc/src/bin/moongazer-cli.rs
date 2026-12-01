// SPDX-License-Identifier: MIT

#[cfg(windows)]
mod inventory;

#[cfg(windows)]
#[path = "setup/init.rs"]
mod init;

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
    use serde_json::{Value, json};

    use super::inventory::{self, ARTIFACTS_USAGE, CHARACTERS_USAGE, WEAPONS_USAGE};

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
  init        Add the CLI to PATH and optionally install a WSL launcher
  start       Start Core in the background
  status      Show Core and automatic-sync status
  stop        Shut down Core
  auto-sync   Control continuous automatic sync
  sync        Start, wait for, or stop a capture session
  import      Import a Leyline snapshot
  snapshot    Print a snapshot section as JSON
  materials   Print materials as TSV, or print the count for one key
  characters  Print characters as TSV
  weapons     Print weapons as TSV
  artifacts   Print artifacts as TSV
  completions Generate shell completion scripts
  help        Show help for a command

Options:
  -h, --help  Print help

Run 'moongazer-cli <COMMAND> --help' for command usage.
";

    const SYNC_HELP: &str = "Manage a capture session

Usage: moongazer-cli sync <COMMAND>

Commands:
  start  Start or reuse a capture and print the session ID
  wait   Wait until the snapshot is saved
  stop   Cancel a capture session

Options:
  -h, --help  Print help
";

    const COMPLETIONS_HELP: &str = "Usage: moongazer-cli completions <bash|zsh|fish|powershell>";
    const AUTO_SYNC_HELP: &str = "Usage: moongazer-cli auto-sync <start|status|stop>\n\nOptions for start:\n  --authorize       Request capture-helper authorization\n  --no-remember     Do not save the authorization grant\n  --wish-auto-read  Enable wish history auto-read for this run\n  -h, --help        Print help";

    fn completion_script(shell: &str) -> Option<&'static str> {
        match shell {
            "bash" => Some("_moongazer_cli() {\n  local cur prev\n  cur=${COMP_WORDS[COMP_CWORD]}\n  prev=${COMP_WORDS[COMP_CWORD-1]}\n  if (( COMP_CWORD == 1 )); then COMPREPLY=( $(compgen -W 'init start status stop sync import snapshot materials characters weapons artifacts completions help' -- \"$cur\") ); return; fi\n  if [[ ${COMP_WORDS[1]} == sync && COMP_CWORD == 2 ]]; then COMPREPLY=( $(compgen -W 'start wait stop' -- \"$cur\") ); return; fi\n  case $prev in --section) COMPREPLY=( $(compgen -W 'materials characters weapons artifacts' -- \"$cur\") ); return;; --uid|--timeout|--max-age|--session|--file) return;; esac\n  case ${COMP_WORDS[1]} in snapshot) COMPREPLY=( $(compgen -W '--uid --section --max-age --help' -- \"$cur\") );; import) COMPREPLY=( $(compgen -W '--uid --file --help' -- \"$cur\") );; materials) COMPREPLY=( $(compgen -W '--uid --max-age --help' -- \"$cur\") );; sync) COMPREPLY=( $(compgen -W '--uid --timeout --session --authorize --compatible --help' -- \"$cur\") );; esac\n}\ncomplete -F _moongazer_cli moongazer-cli\n"),
            "zsh" => Some("#compdef moongazer-cli\n_arguments '1:command:(init start status stop sync import snapshot materials characters weapons artifacts completions help)' '*::argument:->args'\ncase $words[2] in sync) _arguments '2:action:(start wait stop)' '*:option:(--uid --timeout --session --authorize --compatible --help)' ;; snapshot) _arguments '*:option:(--uid --section --max-age --help)' ;; import) _arguments '*:option:(--uid --file --help)' ;; materials) _arguments '*:option:(--uid --max-age --help)' ;; esac\n"),
            "fish" => Some("complete -c moongazer-cli -f -n '__fish_use_subcommand' -a 'init start status stop sync import snapshot materials characters weapons artifacts completions help'\ncomplete -c moongazer-cli -f -n '__fish_seen_subcommand_from sync; and not __fish_seen_subcommand_from start wait stop' -a 'start wait stop'\ncomplete -c moongazer-cli -l uid -r -n '__fish_seen_subcommand_from sync import snapshot materials characters weapons artifacts'\ncomplete -c moongazer-cli -l timeout -r -n '__fish_seen_subcommand_from sync'\ncomplete -c moongazer-cli -l session -r -n '__fish_seen_subcommand_from sync'\ncomplete -c moongazer-cli -l section -r -a 'materials characters weapons artifacts' -n '__fish_seen_subcommand_from snapshot'\ncomplete -c moongazer-cli -l max-age -r -n '__fish_seen_subcommand_from snapshot materials characters weapons artifacts'\ncomplete -c moongazer-cli -l file -r -n '__fish_seen_subcommand_from import'\ncomplete -c moongazer-cli -l authorize -n '__fish_seen_subcommand_from sync'\ncomplete -c moongazer-cli -l compatible -n '__fish_seen_subcommand_from sync'\ncomplete -c moongazer-cli -l help -s h\n"),
            "powershell" => Some("Register-ArgumentCompleter -Native -CommandName moongazer-cli -ScriptBlock {\n  param($wordToComplete, $commandAst, $cursorPosition)\n  $tokens = $commandAst.ToString().Split(' ', [System.StringSplitOptions]::RemoveEmptyEntries)\n  $commands = @('init','start','status','stop','sync','import','snapshot','materials','characters','weapons','artifacts','completions','help')\n  $items = if ($tokens.Count -le 1) { $commands } elseif ($tokens.Count -eq 2 -and $tokens[1] -eq 'sync') { @('start','wait','stop') } else { @('--uid','--timeout','--session','--section','--max-age','--file','--authorize','--compatible','--help') }\n  $items | Where-Object { $_ -like \"$wordToComplete*\" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }\n}\n"),
            _ => None,
        }
    }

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
                "init" => return Some(output.write_all(super::init::HELP.as_bytes())),
                "start" => "moongazer-cli start",
                "status" => "moongazer-cli status",
                "stop" => "moongazer-cli stop",
                "auto-sync" => return Some(writeln!(output, "{AUTO_SYNC_HELP}")),
                "sync" => return Some(output.write_all(SYNC_HELP.as_bytes())),
                "import" => IMPORT_USAGE,
                "snapshot" => SNAPSHOT_USAGE,
                "materials" => MATERIALS_USAGE,
                "characters" => CHARACTERS_USAGE,
                "weapons" => WEAPONS_USAGE,
                "artifacts" => ARTIFACTS_USAGE,
                "completions" => COMPLETIONS_HELP,
                _ => return None,
            },
            [command, subcommand] if command == "sync" => match subcommand.as_str() {
                "start" => SYNC_START_USAGE,
                "wait" => SYNC_WAIT_USAGE,
                "stop" => SYNC_STOP_USAGE,
                _ => return None,
            },
            [command, subcommand] if command == "auto-sync" => match subcommand.as_str() {
                "start" => AUTO_SYNC_HELP,
                "status" => "Usage: moongazer-cli auto-sync status",
                "stop" => "Usage: moongazer-cli auto-sync stop",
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

    fn auto_sync(mut args: Vec<String>, mut output: impl Write) -> Result<(), String> {
        if args.is_empty() {
            return Err("invalid_arguments".into());
        }
        let action = args.remove(0);
        let name = pipe::name().map_err(|_| "identity_unavailable")?;
        let reply = match action.as_str() {
            "status" if args.is_empty() => client::send(&name, Command::DesktopCaptureStatus),
            "start" => {
                let authorize = flag(&mut args, "--authorize");
                let remember = !flag(&mut args, "--no-remember");
                let wish_auto_read = flag(&mut args, "--wish-auto-read");
                if !args.is_empty() {
                    return Err("invalid_arguments".into());
                }
                let started = client::send(&name, Command::DesktopCaptureStart {
                    authorize,
                    remember,
                    wish_auto_read,
                });
                if started.status != "ok" {
                    return Err(started.status);
                }
                client::send(&name, Command::DesktopCaptureStatus)
            }
            "stop" if args.is_empty() => {
                let stopped = client::send(&name, Command::DesktopCaptureStop);
                if stopped.status != "ok" {
                    return Err(stopped.status);
                }
                client::send(&name, Command::DesktopCaptureStatus)
            }
            _ => return Err("invalid_arguments".into()),
        };
        if reply.status != "ok" {
            return Err(reply.status);
        }
        let data = reply.data;
        writeln!(output, "Automatic sync") .map_err(|_| "output_error")?;
        writeln!(output, "  Phase: {}", phase_label(data["phase"].as_str())).map_err(|_| "output_error")?;
        writeln!(output, "  Capture helper: {}", data["helper"].as_str().unwrap_or("unknown")).map_err(|_| "output_error")?;
        writeln!(output, "  Game connected: {}", data["server"].as_str().unwrap_or("no")).map_err(|_| "output_error")?;
        writeln!(output, "  In world: {}", data["entered"].as_bool().unwrap_or(false)).map_err(|_| "output_error")?;
        writeln!(output, "  Data saved: {}", data["settled"].as_bool().unwrap_or(false)).map_err(|_| "output_error")?;
        if let Some(problem) = data["problem"]["kind"].as_str() {
            writeln!(output, "  Problem: {problem}").map_err(|_| "output_error")?;
        }
        output.flush().map_err(|_| "output_error".into())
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

    fn write_fields(
        output: &mut impl Write,
        prefix: &str,
        fields: &[&str],
        data: &Value,
    ) -> io::Result<()> {
        for field in fields {
            match &data[*field] {
                Value::String(value) => writeln!(output, "{prefix}{field}={value}")?,
                value if value.is_number() || value.is_boolean() => {
                    writeln!(output, "{prefix}{field}={value}")?
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn phase_label(value: Option<&str>) -> &str {
        match value {
            Some("off") => "off",
            Some("starting") => "starting",
            Some("waitingGame") => "waiting for game",
            Some("waitingLogin") => "waiting for login",
            Some("connected") => "connected",
            Some("interrupted") => "interrupted",
            _ => "unknown",
        }
    }

    fn write_status(mut output: impl Write, core: &Value, capture: &Value) -> io::Result<()> {
        writeln!(output, "Core")?;
        writeln!(output, "  State: {}", core["state"].as_str().unwrap_or("unknown"))?;
        if let Some(pid) = core["pid"].as_u64() {
            writeln!(output, "  PID: {pid}")?;
        }
        writeln!(output, "  Automatic sync")?;
        writeln!(output, "    Phase: {}", phase_label(capture["phase"].as_str()))?;
        writeln!(output, "    Capture helper: {}", capture["helper"].as_str().unwrap_or("unknown"))?;
        writeln!(output, "    Game connected: {}", capture["server"].as_str().unwrap_or("no"))?;
        writeln!(output, "    In world: {}", capture["entered"].as_bool().unwrap_or(false))?;
        writeln!(output, "    Data saved: {}", capture["settled"].as_bool().unwrap_or(false))?;
        if let Some(account) = capture["account"].as_object() {
            for field in ["uid", "nickname"] {
                if let Some(value) = account.get(field).and_then(Value::as_str) {
                    let label = if field == "uid" { "Account UID" } else { "Account name" };
                    writeln!(output, "    {label}: {value}")?;
                }
            }
        }
        if let Some(problem) = capture["problem"]["kind"].as_str() {
            writeln!(output, "    Problem: {problem}")?;
        }
        if let Some(sync) = core["sync"].as_object() {
            writeln!(output, "  On-demand sync")?;
            for (field, label) in [("state", "State"), ("session", "Session"), ("uid", "UID")] {
                if let Some(value) = sync.get(field).and_then(Value::as_str) {
                    writeln!(output, "    {label}: {value}")?;
                }
            }
        }
        output.flush()
    }

    const SNAPSHOT_FIELDS: &[&str] = &["snapshot_id", "observed_at", "duplicate"];

    fn write_control_reply(
        mut output: impl Write,
        action: &str,
        subcommand: &str,
        data: &Value,
    ) -> io::Result<()> {
        match (action, subcommand) {
            ("start" | "status", _) => {
                write_fields(&mut output, "", &["state", "pid"], data)?;
                let sync = &data["sync"];
                write_fields(
                    &mut output,
                    "sync_",
                    &["state", "session", "uid", "started_at"],
                    sync,
                )?;
                write_fields(&mut output, "sync_", SNAPSHOT_FIELDS, &sync["snapshot"])
            }
            ("sync", "start") => {
                let session = data["session"]
                    .as_str()
                    .filter(|id| !id.is_empty() && !id.chars().any(char::is_whitespace))
                    .ok_or(io::ErrorKind::InvalidData)?;
                writeln!(output, "{session}")
            }
            ("sync", "wait" | "stop") => {
                write_fields(
                    &mut output,
                    "",
                    &["state", "session", "uid", "started_at"],
                    data,
                )?;
                write_fields(&mut output, "", SNAPSHOT_FIELDS, &data["snapshot"])
            }
            ("import", _) => {
                write_fields(&mut output, "", &["uid"], data)?;
                write_fields(&mut output, "", SNAPSHOT_FIELDS, data)
            }
            ("stop", _) => write_fields(&mut output, "", &["state"], data),
            _ => Err(io::ErrorKind::InvalidInput.into()),
        }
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
        if args.first().is_some_and(|arg| arg == "init") {
            return super::init::run(&args[1..]);
        }
        if args.first().is_some_and(|arg| arg == "completions") {
            let Some(shell) = args.get(1).filter(|_| args.len() == 2) else {
                eprintln!("moongazer-cli completions: expected one shell name");
                eprintln!("Usage: {COMPLETIONS_HELP}");
                return ExitCode::from(2);
            };
            return match completion_script(shell) {
                Some(script) => {
                    if io::stdout().lock().write_all(script.as_bytes()).is_ok() {
                        ExitCode::SUCCESS
                    } else {
                        ExitCode::FAILURE
                    }
                }
                None => {
                    eprintln!("moongazer-cli completions: unsupported shell '{shell}'");
                    eprintln!("Usage: {COMPLETIONS_HELP}");
                    ExitCode::from(2)
                }
            };
        }
        if args.first().is_some_and(|arg| arg == "auto-sync") {
            let _ = args.remove(0);
            return match auto_sync(args, io::stdout().lock()) {
                Ok(()) => ExitCode::SUCCESS,
                Err(status) => {
                    eprintln!("moongazer-cli auto-sync: {status}");
                    if status == "invalid_arguments" {
                        eprintln!("Usage: moongazer-cli auto-sync <start|status|stop> [options]");
                    }
                    exit_code(&status)
                }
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
        let action = args.first().cloned().unwrap_or_default();
        let subcommand = args.get(1).cloned().unwrap_or_default();
        let reply = match pipe::name() {
            Ok(name) => command(&name, args).unwrap_or_else(|_| {
                if action == "snapshot" {
                    Reply::new("invalid_arguments", json!({"usage": SNAPSHOT_USAGE}))
                } else {
                    Reply::code("invalid_arguments")
                }
            }),
            Err(_) => Reply::code("identity_unavailable"),
        };
        let mut output = io::stdout().lock();
        if action == "snapshot" {
            if serde_json::to_writer(&mut output, &reply).is_err()
                || output.write_all(b"\n").is_err()
            {
                return ExitCode::FAILURE;
            }
        } else if reply.status == "ok" {
            let result = if action == "status" {
                let capture = pipe::name().map(|name| client::send(&name, Command::DesktopCaptureStatus));
                match capture {
                    Ok(capture) if capture.status == "ok" => write_status(&mut output, &reply.data, &capture.data),
                    Ok(capture) => {
                        eprintln!("moongazer-cli status: automatic sync status unavailable ({})", capture.status);
                        write_status(&mut output, &reply.data, &Value::Null)
                    }
                    Err(_) => write_status(&mut output, &reply.data, &Value::Null),
                }
            } else {
                write_control_reply(&mut output, &action, &subcommand, &reply.data)
            };
            if let Err(error) = result {
                eprintln!("moongazer-cli {action}: {error}");
                return ExitCode::FAILURE;
            }
        } else {
            let label = if action.is_empty() {
                "moongazer-cli".to_owned()
            } else {
                format!("moongazer-cli {action}")
            };
            eprintln!("{label}: {}", reply.status);
            if reply.status == "invalid_arguments" {
                eprintln!("Run 'moongazer-cli --help' for usage.");
            }
        }
        exit_code(&reply.status)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn control_replies_have_shell_friendly_output() -> io::Result<()> {
            let snapshot = json!({
                "uid": "100000001", "snapshot_id": 4, "observed_at": 123, "duplicate": false
            });
            let sync = json!({
                "state": "saved", "session": "12-34-1", "uid": "100000001",
                "started_at": 100, "snapshot": snapshot
            });
            let cases = [
                (
                    "status",
                    "",
                    json!({"state": "ready", "pid": 12, "sync": null}),
                    "state=ready\npid=12\n",
                ),
                (
                    "start",
                    "",
                    json!({"state": "ready", "pid": 12, "sync": sync}),
                    concat!(
                        "state=ready\npid=12\nsync_state=saved\nsync_session=12-34-1\n",
                        "sync_uid=100000001\nsync_started_at=100\nsync_snapshot_id=4\n",
                        "sync_observed_at=123\nsync_duplicate=false\n"
                    ),
                ),
                ("stop", "", json!({"state": "stopped"}), "state=stopped\n"),
                ("sync", "start", json!({"session": "12-34-1"}), "12-34-1\n"),
                (
                    "sync",
                    "wait",
                    sync,
                    concat!(
                        "state=saved\nsession=12-34-1\nuid=100000001\nstarted_at=100\n",
                        "snapshot_id=4\nobserved_at=123\nduplicate=false\n"
                    ),
                ),
                (
                    "sync",
                    "stop",
                    json!({"state": "cancelled", "session": "12-34-1"}),
                    "state=cancelled\nsession=12-34-1\n",
                ),
                (
                    "import",
                    "",
                    snapshot,
                    "uid=100000001\nsnapshot_id=4\nobserved_at=123\nduplicate=false\n",
                ),
            ];
            for (action, subcommand, payload, expected) in cases {
                let mut text = Vec::new();
                write_control_reply(&mut text, action, subcommand, &payload)?;
                assert_eq!(text, expected.as_bytes(), "{action} {subcommand}");
            }
            Ok(())
        }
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
