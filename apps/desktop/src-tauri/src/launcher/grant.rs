// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Starting the game without Windows asking each time, after one prompt
//! allowed it (see `capture::grant` for the copy and its tasks). The games
//! allowed are written next to the copy, where only administrators can
//! write; a task names a client and the copy takes no other input, so whoever
//! starts the task gets that game and nothing else. Before it starts the game
//! the copy checks who signed it, holding the file so that it cannot change
//! in between. The files next to the game (its DLLs) are not checked: a
//! program that can change them gets to run as administrator. The README
//! says so. The same goes for what such a program could do instead: have this
//! user trust a root certificate of its own, or change the environment
//! variables the game starts with.

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use anyhow::{Context, anyhow};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::Storage::FileSystem::SECURITY_IDENTIFICATION;

use super::{Client, Error, Launcher, Preferences};
use crate::capture::grant::{self, CLIENTS, GAMES, Grant, Job, LAUNCH_ARG};
use crate::capture::link;
use crate::capture::service::GAME_PROCESSES;
use crate::snapshots::Storage;
use crate::win::{self, ElevateError, capture::PipeEnd};

/// Allows the games to start: `--authorize-launch <identifier>`, then each
/// client followed by its exe. Run elevated, which asks the user.
const AUTHORIZE_ARG: &str = "--authorize-launch";
/// A launch's two pipes, named for the app and the Windows session.
const PIPE_PREFIX: &str = r"\\.\pipe\moongazer-launch-";
/// After the prompt: checking the games, some 350 MB each, and copying this
/// exe, also from a slow disk.
const AUTHORIZE_WAIT: Duration = Duration::from_secs(180);

const EXIT_ARGUMENTS: i32 = 2;
const EXIT_PIPE: i32 = 3;
const EXIT_FAILED: i32 = 4;

/// Off by default: it allows more than starting the game.
const ON: &str = "launcher.grant";
/// Why the last launch still asked, as JSON; absent or null when it did not.
const FAILURE: &str = "launcher.grantFailure";

/// The games the copy starts.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
struct Games {
    cn: Option<PathBuf>,
    global: Option<PathBuf>,
}

impl Games {
    fn get(&self, client: Client) -> Option<&Path> {
        match client {
            Client::Cn => self.cn.as_deref(),
            Client::Global => self.global.as_deref(),
        }
    }

    fn set(&mut self, client: Client, path: PathBuf) {
        match client {
            Client::Cn => self.cn = Some(path),
            Client::Global => self.global = Some(path),
        }
    }

    /// `None` when nothing was allowed yet.
    fn read(grant: &Grant) -> Option<Self> {
        let text = fs::read(grant.dir().ok()?.join(GAMES)).ok()?;
        serde_json::from_slice(&text).ok()
    }

    fn allows(&self, client: Client, path: &Path) -> bool {
        self.get(client)
            .is_some_and(|allowed| allowed.as_os_str().eq_ignore_ascii_case(path.as_os_str()))
    }
}

impl Client {
    const ALL: [Self; 2] = [Self::Cn, Self::Global];

    fn name(self) -> &'static str {
        CLIENTS[self as usize]
    }

    fn named(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|client| client.name() == name)
    }
}

/// How a launch by the copy went, sent up its pipe.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Report {
    /// The game's process ID, from starting it.
    Started(u32),
    /// A game runs already.
    Running,
    /// The file is gone, another, or not signed by the game's publisher.
    Refused,
    /// Windows did not start it, with this error code.
    Failed(u32),
}

impl Report {
    fn bytes(self) -> [u8; 5] {
        let (tag, value) = match self {
            Self::Started(pid) => (0, pid),
            Self::Running => (1, 0),
            Self::Refused => (2, 0),
            Self::Failed(code) => (3, code),
        };
        let mut bytes = [tag; 5];
        bytes[1..].copy_from_slice(&value.to_le_bytes());
        bytes
    }

    fn read(bytes: [u8; 5]) -> Option<Self> {
        let [tag, value @ ..] = bytes;
        let value = u32::from_le_bytes(value);
        Some(match tag {
            0 => Self::Started(value),
            1 => Self::Running,
            2 => Self::Refused,
            3 => Self::Failed(value),
            _ => return None,
        })
    }
}

/// Why the game did not start without a prompt, or could not be allowed to.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum Failure {
    /// This folder for the copy holds files that are not the grant's.
    Folder(String),
    /// Other programs can replace Program Files, or that cannot be told.
    Unprotected,
    /// The elevated part did not copy itself or register the tasks.
    Authorize,
    /// The task did not start the copy, or it did not answer.
    Task,
    /// The copy did not take the game file for the one allowed.
    Refused,
    /// The copy could not start the game, for this reason.
    Start(String),
}

/// What kept a launch from being allowed.
#[derive(Debug, PartialEq, Eq)]
enum Stop {
    /// The user said no to the prompt.
    Declined,
    Failure(Failure),
}

/// Runs the launch mode or its authorization when the command line asks for
/// it, returning the exit code; `None` for a normal start.
pub fn run_if_asked() -> Option<i32> {
    let mut args = std::env::args_os().skip(1);
    let mode = args.next()?;
    if mode != LAUNCH_ARG && mode != AUTHORIZE_ARG {
        return None;
    }
    // Before anything loads a DLL by name (see the function).
    win::capture::load_dlls_from_system32();
    let args: Option<Vec<String>> = args.map(|arg| arg.into_string().ok()).collect();
    let args = args.unwrap_or_default();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let [identifier, rest @ ..] = args.as_slice() else {
        return Some(EXIT_ARGUMENTS);
    };
    if !grant::valid_identifier(identifier) {
        return Some(EXIT_ARGUMENTS);
    }
    Some(if mode == AUTHORIZE_ARG {
        match games_from(rest) {
            Some(games) => authorize_games(identifier, &games).map_or(EXIT_FAILED, |()| 0),
            None => EXIT_ARGUMENTS,
        }
    } else {
        match rest {
            [client] => Client::named(client).map_or(EXIT_ARGUMENTS, |client| {
                report_launch(identifier, client).map_or(EXIT_PIPE, |()| 0)
            }),
            _ => EXIT_ARGUMENTS,
        }
    })
}

/// Clients and their exes by turns, at least one.
fn games_from(args: &[&str]) -> Option<Games> {
    let (pairs, rest) = args.as_chunks::<2>();
    if pairs.is_empty() || !rest.is_empty() {
        return None;
    }
    let mut games = Games::default();
    for [client, path] in pairs {
        games.set(Client::named(client)?, PathBuf::from(path));
    }
    Some(games)
}

/// Elevated: allows `games`, each of which must be the game.
fn authorize_games(identifier: &str, games: &Games) -> anyhow::Result<()> {
    for client in Client::ALL {
        if let Some(path) = games.get(client) {
            client.validate(path).map_err(|_| anyhow!("not the game"))?;
        }
    }
    grant::authorize(identifier, Job::Launch, Some(&serde_json::to_vec(games)?))
}

/// Elevated, from the task: starts the game for the app that waits on the
/// pipes. Without one nothing starts.
fn report_launch(identifier: &str, client: Client) -> anyhow::Result<()> {
    let name = pipe_name(identifier)?;
    let open = |end: &str, write: bool| {
        fs::OpenOptions::new()
            .read(!write)
            .write(write)
            // The app's end may not act as this elevated process.
            .security_qos_flags(SECURITY_IDENTIFICATION)
            .open(format!("{name}-{end}"))
    };
    let mut up = open("up", true)?;
    let mut down = open("down", false)?;
    // Comes once the app has checked who this is, and then it waits for the
    // report however long that takes. Fails when the app gave up, which then
    // starts the game another way.
    down.read_exact(&mut [0])?;
    let games = Games::read(&Grant::elevated(identifier, Job::Launch)?).unwrap_or_default();
    let report = start_allowed(&games, client, game_running);
    up.write_all(&report.bytes())?;
    Ok(())
}

/// Starts `client`'s game if it is the one allowed and still the game.
fn start_allowed(games: &Games, client: Client, running: impl FnOnce() -> Option<bool>) -> Report {
    let Some(allowed) = games.get(client) else {
        return Report::Refused;
    };
    // `_held` keeps the file the same from the check to the start.
    let Ok((_held, exe)) = win::grant::hold(allowed) else {
        return Report::Refused;
    };
    if client.validate(&exe).is_err() {
        return Report::Refused;
    }
    if running() == Some(true) {
        return Report::Running;
    }
    let mut game = Command::new(&exe);
    if let Some(dir) = exe.parent() {
        game.current_dir(dir);
    }
    match game.spawn() {
        Ok(child) => Report::Started(child.id()),
        Err(err) => Report::Failed(err.raw_os_error().map_or(0, i32::cast_unsigned)),
    }
}

fn pipe_name(identifier: &str) -> io::Result<String> {
    let session = win::grant::session_id()?;
    Ok(format!("{PIPE_PREFIX}{identifier}-{session}"))
}

fn game_running() -> Option<bool> {
    win::capture::find_processes(&GAME_PROCESSES, &mut Vec::new()).map(|found| !found.is_empty())
}

/// Starts `client`'s game at `path`, which the app has checked: through the
/// task when the user turned that on, which first asks to allow it where
/// needed, else (or when that fails) the ordinary way, where Windows asks.
/// Returns the game's process ID, 0 when it runs but its start went unseen.
pub(super) fn launch(
    app: &AppHandle,
    prefs: &Preferences,
    client: Client,
    path: &Path,
    owner: Option<isize>,
) -> Result<u32, ElevateError> {
    let open = || win::capture::open_game(path, owner);
    let storage = app.state::<Storage>();
    let Some(grant) = Grant::for_user(&app.config().identifier, Job::Launch) else {
        return open();
    };
    if !is_on(&storage, &grant) {
        return open();
    }
    let ready = grant
        .state()
        .is_ok_and(|state| state == grant::State::Ready)
        && grant.protected()
        && Games::read(&grant).is_some_and(|games| games.allows(client, path));
    let (result, failure) = launch_by(
        ready,
        || allow(&grant, prefs, owner),
        || run(&grant, client),
        game_running,
        open,
    );
    if let Some(failure) = &failure {
        tracing::warn!(?failure, "the game did not start without a prompt");
    }
    // A no to the prompt says nothing about whether it works.
    if failure.is_some() || !matches!(result, Err(ElevateError::Declined)) {
        save_failure(&storage, failure.as_ref());
    }
    result
}

/// [`launch`] without Windows; also why it did not go through the task.
fn launch_by(
    ready: bool,
    allow: impl FnOnce() -> Result<(), Stop>,
    run: impl FnOnce() -> Result<Report, Failure>,
    running: impl FnOnce() -> Option<bool>,
    open: impl FnOnce() -> Result<u32, ElevateError>,
) -> (Result<u32, ElevateError>, Option<Failure>) {
    let failure = match if ready { Ok(()) } else { allow() } {
        Err(Stop::Declined) => return (Err(ElevateError::Declined), None),
        Err(Stop::Failure(failure)) => failure,
        Ok(()) => match run() {
            Ok(Report::Started(pid)) => return (Ok(pid), None),
            Ok(Report::Running) => return (Ok(0), None),
            Ok(Report::Refused) => Failure::Refused,
            Ok(Report::Failed(code)) => {
                Failure::Start(io::Error::from_raw_os_error(code.cast_signed()).to_string())
            }
            Err(failure) => {
                // The answer was lost, perhaps not the start. Nothing asked then.
                if running() == Some(true) {
                    return (Ok(0), None);
                }
                failure
            }
        },
    };
    (open(), Some(failure))
}

/// Asks the user to allow the games set, those that are still there.
fn allow(grant: &Grant, prefs: &Preferences, owner: Option<isize>) -> Result<(), Stop> {
    let failed = |failure| Err(Stop::Failure(failure));
    if !grant.protected() {
        return failed(Failure::Unprotected);
    }
    if let Ok(Some(folder)) = grant.foreign_folder() {
        return failed(Failure::Folder(folder.display().to_string()));
    }
    let mut parameters = format!("{AUTHORIZE_ARG} {}", grant.identifier());
    for client in Client::ALL {
        if let Some(path) = prefs.path(client)
            && client.validate(path).is_ok()
        {
            // A path has no quotes in it, and this one ends in ".exe".
            parameters.push_str(&format!(" {} \"{}\"", client.name(), path.display()));
        }
    }
    let Ok(exe) = std::env::current_exe() else {
        return failed(Failure::Authorize);
    };
    match win::capture::run_elevated(&exe, &parameters, owner) {
        Ok(process) => match win::capture::exit_code(&process.process, AUTHORIZE_WAIT) {
            Some(0) => {
                tracing::info!("starting the game without a prompt was allowed");
                Ok(())
            }
            code => {
                tracing::warn!(?code, "allowing the game to start without a prompt failed");
                failed(Failure::Authorize)
            }
        },
        Err(ElevateError::Declined) => Err(Stop::Declined),
        Err(ElevateError::Failed(_)) => failed(Failure::Authorize),
    }
}

/// Has the task start `client`'s game.
fn run(grant: &Grant, client: Client) -> Result<Report, Failure> {
    let report = run_task(grant, client).map_err(|err| {
        tracing::warn!(error = %format!("{err:#}"), "the launch task failed");
        Failure::Task
    })?;
    if let Report::Started(pid) = report {
        // The copy has no window the user clicked in, so the game it starts
        // may not come to the front by itself.
        win::capture::allow_foreground(pid);
    }
    Ok(report)
}

fn run_task(grant: &Grant, client: Client) -> anyhow::Result<Report> {
    let name = pipe_name(grant.identifier())?;
    let up = win::capture::create_pipe(&format!("{name}-up"), PipeEnd::Inbound)
        .context("creating the pipe from the launch")?;
    let down = win::capture::create_pipe(&format!("{name}-down"), PipeEnd::Outbound)
        .context("creating the pipe to the launch")?;
    grant.run_task(Some(client.name()))?;
    let [up, down] = link::connect(None, [up, down])?;
    let copy = link::opened_by_copy(grant, &up)?;
    link::opened_by(copy.pid, &up, &down)?;
    // The copy starts nothing before this: from here on its word counts.
    let mut down = File::from(down);
    down.write_all(&[1]).context("telling the launch to go")?;
    // However long the check takes: giving up on a start still under way
    // could start the game twice. The pipe closes when the copy exits.
    let mut bytes = [0; 5];
    File::from(up)
        .read_exact(&mut bytes)
        .context("reading the launch's report")?;
    Report::read(bytes).context("an unknown report")
}

/// Also when the setting says off but the game is allowed all the same: that
/// finished after the app had given up on it, or the app's data was deleted.
/// So the switch tells, and turning it off removes it.
fn is_on(storage: &Storage, grant: &Grant) -> bool {
    storage.setting(ON).as_deref() == Some("true") || grant.dir().is_ok_and(|dir| dir.exists())
}

fn save_failure(storage: &Storage, failure: Option<&Failure>) {
    let json = serde_json::to_string(&failure).expect("text and units serialize");
    if storage.set_setting(FAILURE, &json).is_err() {
        tracing::error!("saving why the launch asked failed");
    }
}

/// How the next launch goes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum State {
    /// Nothing is allowed: asks once.
    Missing,
    /// Moongazer was updated: asks once more.
    Outdated,
    /// A game is at another path than the one allowed: asks once more.
    Moved,
    Ready,
}

/// `there`: whether a game's file is; one that is gone is not asked for.
fn state(
    copy: grant::State,
    games: Option<&Games>,
    prefs: &Preferences,
    there: impl Fn(&Path) -> bool,
) -> State {
    match copy {
        grant::State::Missing => State::Missing,
        grant::State::Outdated => State::Outdated,
        grant::State::Ready => {
            let allowed = Client::ALL.into_iter().all(|client| {
                prefs.path(client).is_none_or(|path| {
                    !there(path) || games.is_some_and(|games| games.allows(client, path))
                })
            });
            if allowed { State::Ready } else { State::Moved }
        }
    }
}

#[derive(Serialize)]
pub struct LaunchGrant {
    /// Whether this Windows account can have it.
    available: bool,
    on: bool,
    /// Null when off, or when it could not be read.
    state: Option<State>,
    failure: Option<Failure>,
}

#[tauri::command]
pub async fn launch_grant(app: AppHandle) -> Result<LaunchGrant, Error> {
    // Compares two copies of the exe, tens of MB.
    tauri::async_runtime::spawn_blocking(move || {
        let storage = app.state::<Storage>();
        let prefs = app.state::<Launcher>().prefs()?;
        let grant = Grant::for_user(&app.config().identifier, Job::Launch);
        let on = grant.as_ref().is_some_and(|grant| is_on(&storage, grant));
        // The next launch asks, however the last one went.
        let unprotected = on && grant.as_ref().is_some_and(|grant| !grant.protected());
        Ok(LaunchGrant {
            available: grant.is_some(),
            on,
            state: grant.filter(|_| on).and_then(|grant| {
                let copy = grant.state().ok()?;
                let games = Games::read(&grant);
                Some(state(copy, games.as_ref(), &prefs, Path::is_file))
            }),
            failure: if unprotected {
                Some(Failure::Unprotected)
            } else {
                storage
                    .setting(FAILURE)
                    .and_then(|json| serde_json::from_str::<Option<Failure>>(&json).ok())
                    .flatten()
            },
        })
    })
    .await
    .map_err(|err| Error::Failed(err.to_string()))?
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum GrantError {
    /// A game is being started.
    Busy,
    /// No game file is set that could be allowed.
    NoGame,
    /// The elevation prompt was answered no.
    Declined,
    Storage,
    /// Removing the copy and its tasks failed.
    Remove(String),
    #[serde(untagged)]
    Failure(Failure),
}

/// On asks the user at once and holds only when that worked; off removes the
/// copy, its tasks and the paths, which asks as well.
#[tauri::command]
pub async fn set_launch_grant(app: AppHandle, on: bool) -> Result<(), GrantError> {
    tauri::async_runtime::spawn_blocking(move || {
        let launcher = app.state::<Launcher>();
        let _guard = launcher
            .launching
            .try_lock()
            .map_err(|_| GrantError::Busy)?;
        let storage = app.state::<Storage>();
        let owner = super::owner(&app);
        if let Some(grant) = Grant::for_user(&app.config().identifier, Job::Launch) {
            if on {
                let prefs = launcher.prefs().map_err(|_| GrantError::Storage)?;
                let playable = |client: Client| {
                    prefs
                        .path(client)
                        .is_some_and(|path| client.validate(path).is_ok())
                };
                if !Client::ALL.into_iter().any(playable) {
                    return Err(GrantError::NoGame);
                }
                allow(&grant, &prefs, owner).map_err(|stop| match stop {
                    Stop::Declined => GrantError::Declined,
                    Stop::Failure(failure) => GrantError::Failure(failure),
                })?;
            } else if grant.dir().is_ok_and(|dir| dir.exists()) {
                grant.revoke_elevated(owner).map_err(|err| match err {
                    ElevateError::Declined => GrantError::Declined,
                    ElevateError::Failed(err) => GrantError::Remove(err.to_string()),
                })?;
                tracing::info!("the launch grant was removed");
            }
        }
        save_failure(&storage, None);
        storage
            .set_setting(ON, &on.to_string())
            .map_err(|_| GrantError::Storage)
    })
    .await
    .map_err(|err| GrantError::Remove(err.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    const CN: &str = r"D:\Games\YuanShen.exe";
    const GLOBAL: &str = r"D:\Games\GenshinImpact.exe";

    fn games(cn: Option<&str>, global: Option<&str>) -> Games {
        Games {
            cn: cn.map(Into::into),
            global: global.map(Into::into),
        }
    }

    fn not_opened() -> Result<u32, ElevateError> {
        panic!("must not open the game the ordinary way")
    }

    #[test]
    fn reports_survive_the_pipe() {
        for report in [
            Report::Started(0xdead_beef),
            Report::Running,
            Report::Refused,
            Report::Failed(740),
        ] {
            assert_eq!(Report::read(report.bytes()), Some(report));
        }
        assert_eq!(Report::read([9, 0, 0, 0, 0]), None);
    }

    #[test]
    fn only_known_clients_are_allowed_a_path() {
        assert_eq!(games_from(&["cn", CN]), Some(games(Some(CN), None)));
        assert_eq!(
            games_from(&["cn", CN, "global", GLOBAL]),
            Some(games(Some(CN), Some(GLOBAL)))
        );
        for args in [&[][..], &["cn"], &["cn", CN, "global"], &["other", CN]] {
            assert_eq!(games_from(args), None, "{args:?}");
        }
    }

    #[test]
    fn a_launch_asks_again_after_an_update_or_a_new_path() {
        let mut prefs = Preferences::default();
        prefs.cn.path = Some(CN.into());
        let allowed = games(Some(&CN.to_lowercase()), None);
        let ready = grant::State::Ready;
        let state = |copy, games, prefs: &Preferences| state(copy, games, prefs, |_| true);
        assert_eq!(state(ready, Some(&allowed), &prefs), State::Ready);
        assert_eq!(state(ready, None, &prefs), State::Moved);
        prefs.global.path = Some(GLOBAL.into());
        assert_eq!(state(ready, Some(&allowed), &prefs), State::Moved);
        prefs.global.path = None;
        prefs.cn.path = Some(r"E:\Games\YuanShen.exe".into());
        assert_eq!(state(ready, Some(&allowed), &prefs), State::Moved);
        let outdated = state(grant::State::Outdated, Some(&allowed), &prefs);
        assert_eq!(outdated, State::Outdated);
        assert_eq!(state(grant::State::Missing, None, &prefs), State::Missing);
    }

    #[test]
    fn a_game_that_is_gone_does_not_ask_again() {
        let mut prefs = Preferences::default();
        prefs.cn.path = Some(CN.into());
        prefs.global.path = Some(GLOBAL.into());
        let allowed = games(Some(CN), None);
        let ready = grant::State::Ready;
        let there = |path: &Path| path == Path::new(CN);
        assert_eq!(state(ready, Some(&allowed), &prefs, there), State::Ready);
        assert_eq!(state(ready, Some(&allowed), &prefs, |_| true), State::Moved);
    }

    #[test]
    fn an_allowed_game_starts_through_the_task_alone() {
        let run = || Ok(Report::Started(42));
        let running = || panic!("the report says it");
        let unasked = || panic!("allowed already");
        let (result, failure) = launch_by(true, unasked, run, running, not_opened);
        assert_eq!(result.ok(), Some(42));
        assert_eq!(failure, None);
        // Not allowed yet: one prompt, then the task.
        let (result, failure) = launch_by(false, || Ok(()), run, running, not_opened);
        assert_eq!(result.ok(), Some(42));
        assert_eq!(failure, None);
    }

    #[test]
    fn a_no_to_the_prompt_starts_nothing() {
        let (result, failure) = launch_by(
            false,
            || Err(Stop::Declined),
            || panic!("not allowed"),
            || panic!("not started"),
            not_opened,
        );
        assert!(matches!(result, Err(ElevateError::Declined)));
        assert_eq!(failure, None);
    }

    #[test]
    fn whatever_fails_falls_back_to_the_ordinary_start_and_says_why() {
        for (report, expected) in [
            (Ok(Report::Refused), Failure::Refused),
            (Err(Failure::Task), Failure::Task),
        ] {
            let (result, failure) = launch_by(true, || Ok(()), || report, || Some(false), || Ok(7));
            assert_eq!(result.ok(), Some(7));
            assert_eq!(failure, Some(expected));
        }
        let (result, failure) = launch_by(
            false,
            || Err(Stop::Failure(Failure::Unprotected)),
            || panic!("not allowed"),
            || panic!("not started"),
            || Err(ElevateError::Declined),
        );
        assert!(matches!(result, Err(ElevateError::Declined)));
        assert_eq!(failure, Some(Failure::Unprotected));
    }

    #[test]
    fn a_game_that_runs_is_not_started_again() {
        let lost = || Err(Failure::Task);
        let (result, failure) = launch_by(true, || Ok(()), lost, || Some(true), not_opened);
        assert_eq!(result.ok(), Some(0));
        assert_eq!(failure, None);
        let seen = || Ok(Report::Running);
        let (result, failure) = launch_by(true, || Ok(()), seen, || Some(true), not_opened);
        assert_eq!(result.ok(), Some(0));
        assert_eq!(failure, None);
    }

    /// Everything in place but the signer: a Windows program under the game's
    /// name. Nothing is started.
    #[test]
    fn only_the_game_itself_is_started() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("YuanShen.exe");
        let allowed = games(exe.to_str(), None);
        let start =
            |games: &Games, client| start_allowed(games, client, || panic!("refused before this"));
        // Not allowed, or not there.
        assert_eq!(start(&Games::default(), Client::Cn), Report::Refused);
        assert_eq!(start(&allowed, Client::Global), Report::Refused);
        assert_eq!(start(&allowed, Client::Cn), Report::Refused);
        let program = win::capture::system_dir().unwrap().join("where.exe");
        fs::copy(program, &exe).unwrap();
        let data = dir.path().join("YuanShen_Data");
        fs::create_dir(&data).unwrap();
        fs::write(data.join("globalgamemanagers"), []).unwrap();
        assert_eq!(start(&allowed, Client::Cn), Report::Refused);
    }

    #[test]
    #[ignore = "set MOONGAZER_TEST_GAME to an installed game executable; never launches it"]
    fn the_installed_game_passes_up_to_its_start() {
        let path = PathBuf::from(std::env::var_os("MOONGAZER_TEST_GAME").unwrap());
        let client = Client::ALL
            .into_iter()
            .find(|client| client.matches(&path))
            .unwrap();
        let mut allowed = Games::default();
        allowed.set(client, path);
        assert_eq!(
            start_allowed(&allowed, client, || Some(true)),
            Report::Running
        );
    }

    #[test]
    fn failures_are_kept_and_told_as_the_page_reads_them() {
        let failure = Some(Failure::Start("no".to_owned()));
        let json = serde_json::to_string(&failure).unwrap();
        assert_eq!(json, r#"{"kind":"start","message":"no"}"#);
        assert_eq!(
            serde_json::from_str::<Option<Failure>>(&json).unwrap(),
            failure
        );
        assert_eq!(
            serde_json::to_value([
                GrantError::NoGame,
                GrantError::Failure(Failure::Unprotected)
            ])
            .unwrap(),
            serde_json::json!([{ "kind": "noGame" }, { "kind": "unprotected" }])
        );
    }
}
