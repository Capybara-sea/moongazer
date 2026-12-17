// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Starting the sync helper, or the game, without the elevation prompt, after
//! one prompt allowed it. [`authorize`], run elevated, copies this exe into
//! Program Files, where only administrators can write, and registers a
//! scheduled task that runs the copy's capture mode (or its launch mode, see
//! `launcher::grant`) with the highest privileges; starting that task asks
//! nothing. What runs elevated is the copy, never the exe the user can
//! replace, and the task passes fixed arguments, so whoever starts it gets
//! that mode and nothing more. Once this exe changes (an update), the copy no
//! longer matches and the next start authorizes again. Syncing and launching
//! are allowed apart, each with a copy and tasks of its own.

use std::fs;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};

use super::helper::PIPE_PREFIX;
use crate::win;
use crate::win::capture::ElevateError;
use crate::win::grant as sys;

/// Runs the capture mode for the task: `--capture-task <identifier>`.
pub const TASK_ARG: &str = "--capture-task";
/// After the capture mode's pipe name: authorize first.
pub const AUTHORIZE_ARG: &str = "--authorize";
/// Removes tasks and copies, then exits: `--unauthorize <identifier>` for
/// all of the app's, with a job's name after it only that job's.
pub const REVOKE_ARG: &str = "--unauthorize";
/// Starts a game for its task: `--launch-task <identifier> <client>`.
pub const LAUNCH_ARG: &str = "--launch-task";
/// The clients [`LAUNCH_ARG`] takes.
pub const CLIENTS: [&str; 2] = ["cn", "global"];
/// Next to the copy that launches: the only games it starts.
pub const GAMES: &str = "games.json";

const EXE: &str = "moongazer.exe";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// After the prompt: deleting a task and a folder.
const REVOKE_WAIT: Duration = Duration::from_secs(30);

/// What a grant lets start without the prompt.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Job {
    Sync,
    Launch,
}

impl Job {
    /// As [`REVOKE_ARG`] takes it.
    fn name(self) -> &'static str {
        match self {
            Self::Sync => "sync",
            Self::Launch => "launch",
        }
    }
}

/// The app's identifier, which keeps the task, the copy and the pipe of a
/// test or dev build apart: it goes into a path, a task name and a pipe name,
/// so its dot-separated parts are never empty (no "." or ".." folder).
pub fn valid_identifier(identifier: &str) -> bool {
    (1..=100).contains(&identifier.len())
        && identifier.split('.').all(|part| {
            part.bytes()
                .next()
                .is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        })
}

/// One job's tasks and copy, of one app (by its identifier) for this user.
pub struct Grant {
    identifier: String,
    sid: String,
    job: Job,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    /// No copy: the next start authorizes.
    Missing,
    /// The copy is another build than this exe: the next start authorizes.
    Outdated,
    /// Starts go through the task.
    Ready,
}

impl Grant {
    /// The grant this user can have; `None` unless they are an administrator
    /// whose elevation takes only a yes, as only then the task gets the
    /// highest privileges.
    pub fn for_user(identifier: &str, job: Job) -> Option<Self> {
        if !valid_identifier(identifier) || !sys::limited_admin() {
            return None;
        }
        Self::elevated(identifier, job).ok()
    }

    /// The same, from the elevated process the yes started.
    pub fn elevated(identifier: &str, job: Job) -> io::Result<Self> {
        Ok(Self {
            identifier: identifier.to_owned(),
            sid: sys::user_sid()?,
            job,
        })
    }

    pub fn identifier(&self) -> &str {
        &self.identifier
    }

    /// The job's folder in Program Files, the app's folder in it, and this
    /// user's in that: one copy per app and user, so users on different
    /// versions do not replace or remove each other's. The jobs share no
    /// folder: v0.7.0 refuses to authorize sync next to [`GAMES`].
    fn folders(&self) -> io::Result<[PathBuf; 3]> {
        let root = sys::program_files()?.join(match self.job {
            Job::Sync => "Moongazer",
            Job::Launch => "Moongazer Launch",
        });
        let app = root.join(&self.identifier);
        let user = app.join(&self.sid);
        Ok([root, app, user])
    }

    pub fn dir(&self) -> io::Result<PathBuf> {
        let [_, _, user] = self.folders()?;
        Ok(user)
    }

    /// The copy the tasks run.
    pub fn exe(&self) -> io::Result<PathBuf> {
        Ok(self.dir()?.join(EXE))
    }

    /// What sets the job's tasks apart: nothing for sync's one, the client
    /// for a launch.
    fn clients(&self) -> &'static [Option<&'static str>] {
        match self.job {
            Job::Sync => &[None],
            Job::Launch => &[Some(CLIENTS[0]), Some(CLIENTS[1])],
        }
    }

    fn task_name(&self, client: Option<&str>) -> String {
        let client = client.map_or(String::new(), |client| format!(" launch {client}"));
        format!(r"\Moongazer\{} {}{client}", self.identifier, self.sid)
    }

    pub fn state(&self) -> Result<State> {
        let copy = self.exe()?;
        if !copy.exists() {
            return Ok(State::Missing);
        }
        let this = std::env::current_exe().context("finding this exe")?;
        let same = fs::metadata(&copy)?.len() == fs::metadata(&this)?.len()
            && fs::read(&copy)? == fs::read(&this)?;
        Ok(if same { State::Ready } else { State::Outdated })
    }

    /// The folder whose other files keep [`authorize`] from using it.
    pub fn foreign_folder(&self) -> Result<Option<PathBuf>> {
        let [root, _, _] = self.folders()?;
        foreign(&root, 0)
    }

    /// Whether this user can put another folder in the place of one above the
    /// copy without being an administrator, which would run what they put
    /// there. No lock on the copy's own folders stops that. Program Files
    /// moved to another drive can be like this. Run by the app, not elevated.
    fn replaceable(&self) -> io::Result<bool> {
        let program_files = sys::program_files()?;
        // Where a link leads as well as the link itself.
        Ok(sys::replaceable(&program_files)?
            || sys::replaceable(&fs::canonicalize(&program_files)?)?)
    }

    /// Whether only an administrator can replace what the tasks run. Not when
    /// that cannot be told.
    pub fn protected(&self) -> bool {
        self.replaceable().is_ok_and(|replaceable| !replaceable)
    }

    /// Starts the task (a launch's for `client`), which returns as soon as it
    /// is started.
    pub fn run_task(&self, client: Option<&str>) -> Result<()> {
        schtasks(&["/Run", "/TN", &self.task_name(client)]).context("starting the task")
    }

    /// Removes the tasks and the copy through an elevated [`REVOKE_ARG`],
    /// which asks the user (`owner` is the window the prompt belongs to).
    pub fn revoke_elevated(&self, owner: Option<isize>) -> Result<(), ElevateError> {
        let exe = std::env::current_exe().map_err(ElevateError::Failed)?;
        let parameters = format!("{REVOKE_ARG} {} {}", self.identifier, self.job.name());
        let process = win::capture::run_elevated(&exe, &parameters, owner)?;
        match win::capture::exit_code(&process.process, REVOKE_WAIT) {
            Some(0) => Ok(()),
            code => Err(ElevateError::Failed(io::Error::other(format!(
                "removing the grant ended with {code:?}"
            )))),
        }
    }
}

/// The two pipes of a capture mode the task started, in session `session`.
pub fn task_pipe(identifier: &str, session: u32) -> String {
    format!("{PIPE_PREFIX}task-{identifier}-{session}")
}

fn schtasks(args: &[&str]) -> Result<()> {
    let status = Command::new(sys::schtasks()?)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .status()?;
    if !status.success() {
        bail!("schtasks exited with {status}");
    }
    Ok(())
}

/// Elevated: copies this exe and registers the tasks that run the copy, all
/// or nothing. `games` is what a launch's [`GAMES`] holds.
pub fn authorize(identifier: &str, job: Job, games: Option<&[u8]>) -> Result<()> {
    let grant = Grant::elevated(identifier, job).context("reading the user")?;
    let folders = grant.folders().context("finding Program Files")?;
    // From the top down: once a folder is locked, only an administrator can
    // swap the one checked in it next.
    ensure!(
        foreign(&folders[0], 0)?.is_none(),
        "a folder for the copy holds files that are not the grant's"
    );
    for folder in &folders {
        locked_folder(folder)?;
    }
    let [_, _, dir] = folders;
    let done = set_up(&grant, &dir, games);
    if done.is_err() {
        // Some of it could start without a prompt while the app says it failed.
        let _ = revoke_job(&grant);
    }
    done
}

/// Fills the locked `dir` and registers the tasks.
fn set_up(grant: &Grant, dir: &Path, games: Option<&[u8]>) -> Result<()> {
    let exe = dir.join(EXE);
    let new = dir.join(format!("{EXE}.new"));
    let xml = dir.join("task.xml");
    let list = dir.join(GAMES);
    // Left from before the lock, each could be a link that carries the
    // writes below into another file.
    for stale in [&new, &xml, &list] {
        match fs::remove_file(stale) {
            Err(err) if err.kind() != io::ErrorKind::NotFound => {
                return Err(anyhow::Error::from(err).context("clearing the folder"));
            }
            _ => {}
        }
    }
    fs::copy(std::env::current_exe()?, &new).context("copying the exe")?;
    fs::rename(&new, &exe).context("replacing the copy")?;
    if let Some(games) = games {
        fs::write(&list, games).context("writing the games")?;
    }
    for client in grant.clients() {
        // One made under this name before could keep letting its maker change it.
        let _ = schtasks(&["/Delete", "/TN", &grant.task_name(*client), "/F"]);
        fs::write(&xml, utf16(&task_xml(grant, *client, &exe))).context("writing the task")?;
        let registered = schtasks(&[
            "/Create",
            "/TN",
            &grant.task_name(*client),
            "/XML",
            &xml.to_string_lossy(),
            "/F",
        ]);
        let _ = fs::remove_file(&xml);
        registered.context("registering the task")?;
    }
    Ok(())
}

/// The folder, from `folder` at `depth` in [`Grant::folders`] down, that holds
/// anything but what grants put there, the topmost when there are several.
/// Program Files\Moongazer can be the app's own folder, which the lock would
/// make read-only for the user, when Program Files is where the user keeps
/// their apps (one PC's was on D:, 2026-12-08).
fn foreign(folder: &Path, depth: usize) -> Result<Option<PathBuf>> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(anyhow::Error::from(err).context("reading a folder for the copy")),
    };
    let mut below = None;
    for entry in entries {
        let entry = entry.context("reading a folder for the copy")?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let is_dir = entry.file_type().is_ok_and(|kind| kind.is_dir());
        let ours = match depth {
            0 => is_dir && valid_identifier(&name),
            1 => is_dir && name.starts_with("S-1-"),
            _ => !is_dir && [EXE, &format!("{EXE}.new"), "task.xml", GAMES].contains(&&*name),
        };
        if !ours {
            return Ok(Some(folder.to_path_buf()));
        }
        if is_dir && below.is_none() {
            below = foreign(&entry.path(), depth + 1)?;
        }
    }
    Ok(below)
}

/// Creates `folder` when missing and locks it (`win::grant::lock_folder`),
/// whatever let others change it before. A link is refused: it would carry
/// the lock and the copy somewhere else.
fn locked_folder(folder: &Path) -> Result<()> {
    match fs::symlink_metadata(folder) {
        Ok(meta) if meta.file_type().is_symlink() || !meta.is_dir() => {
            bail!("a folder for the copy is a link or a file")
        }
        Ok(_) => {}
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            fs::create_dir(folder).context("creating a folder for the copy")?;
        }
        Err(err) => return Err(anyhow::Error::from(err).context("reading a folder for the copy")),
    }
    sys::lock_folder(folder).context("locking a folder for the copy")
}

/// Elevated: removes the tasks and the copy of the job named `job`, or of
/// every job.
pub fn revoke(identifier: &str, job: Option<&str>) -> Result<()> {
    let jobs = [Job::Sync, Job::Launch];
    ensure!(
        job.is_none_or(|name| jobs.iter().any(|job| job.name() == name)),
        "no such job"
    );
    let mut result = Ok(());
    for known in jobs {
        if job.is_none_or(|name| known.name() == name) {
            let revoked = Grant::elevated(identifier, known)
                .context("reading the user")
                .and_then(|grant| revoke_job(&grant));
            // The first error, after trying every job.
            result = result.and(revoked);
        }
    }
    result
}

fn revoke_job(grant: &Grant) -> Result<()> {
    for client in grant.clients() {
        // Fails when there is no task, which is the goal anyway.
        let _ = schtasks(&["/Delete", "/TN", &grant.task_name(*client), "/F"]);
    }
    let dir = grant.dir().context("finding Program Files")?;
    if dir.exists() {
        fs::remove_dir_all(&dir).context("removing the copy")?;
    }
    // The app's and Moongazer's folders go too once no other user's copy is left in them.
    for parent in dir.ancestors().skip(1).take(2) {
        let _ = fs::remove_dir(parent);
    }
    Ok(())
}

/// Windows reads a task file best as UTF-16 with a byte order mark.
fn utf16(text: &str) -> Vec<u8> {
    let mut bytes = vec![0xff, 0xfe];
    for unit in text.encode_utf16() {
        bytes.extend(unit.to_le_bytes());
    }
    bytes
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// Run on demand only, as this user, in their session, with the highest
/// privileges they have, for as long as sync runs.
fn task_xml(grant: &Grant, client: Option<&str>, exe: &Path) -> String {
    let (what, arguments) = match client {
        None => (
            "Moongazer's sync helper",
            format!("{TASK_ARG} {}", grant.identifier),
        ),
        Some(client) => (
            "Genshin Impact from Moongazer",
            format!("{LAUNCH_ARG} {} {client}", grant.identifier),
        ),
    };
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Starts {what} without asking for administrator permission each time.</Description>
  </RegistrationInfo>
  <Principals>
    <Principal id="User">
      <UserId>{sid}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="User">
    <Exec>
      <Command>"{exe}"</Command>
      <Arguments>{arguments}</Arguments>
    </Exec>
  </Actions>
</Task>
"#,
        sid = escape(&grant.sid),
        exe = escape(&exe.to_string_lossy()),
        arguments = escape(&arguments),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifiers_are_dotted_parts_of_lowercase_letters_digits_and_dashes() {
        assert!(valid_identifier("io.github.capybara-sea.moongazer"));
        assert!(valid_identifier("io.github.capybara-sea.moongazer.v02test"));
        for identifier in [
            "",
            "Io.Moongazer",
            "a b",
            r"a\b",
            "a/b",
            "a&b",
            &"a".repeat(101),
            ".",
            "..",
            "io..moongazer",
            "io.moongazer.",
            ".io",
            "io.-x",
        ] {
            assert!(!valid_identifier(identifier), "{identifier}");
        }
    }

    fn grant(job: Job) -> Grant {
        Grant {
            identifier: "io.example.test".to_owned(),
            sid: "S-1-5-21-1-2-3-1001".to_owned(),
            job,
        }
    }

    #[test]
    fn the_task_runs_the_copy_with_fixed_arguments() {
        let grant = grant(Job::Sync);
        let xml = task_xml(
            &grant,
            None,
            Path::new(r"C:\Program Files\Moongazer\a&b\moongazer.exe"),
        );
        assert!(
            xml.contains(
                r#"<Command>"C:\Program Files\Moongazer\a&amp;b\moongazer.exe"</Command>"#
            )
        );
        assert!(xml.contains("<Arguments>--capture-task io.example.test</Arguments>"));
        assert!(xml.contains("<UserId>S-1-5-21-1-2-3-1001</UserId>"));
        assert!(xml.contains("<RunLevel>HighestAvailable</RunLevel>"));
        assert!(!xml.contains("<Triggers>"));
        assert_eq!(
            grant.task_name(None),
            r"\Moongazer\io.example.test S-1-5-21-1-2-3-1001"
        );
    }

    /// The tasks name a client, never a game's path, and share nothing with
    /// sync's, so either grant can go without the other.
    #[test]
    fn launching_has_a_copy_and_a_task_per_client_of_its_own() {
        let launch = grant(Job::Launch);
        assert_ne!(launch.dir().unwrap(), grant(Job::Sync).dir().unwrap());
        assert_eq!(launch.clients(), CLIENTS.map(Some));
        for client in CLIENTS {
            let xml = task_xml(&launch, Some(client), &launch.exe().unwrap());
            assert!(xml.contains(&format!(
                "<Arguments>--launch-task io.example.test {client}</Arguments>"
            )));
            assert!(xml.contains(
                r#"\Moongazer Launch\io.example.test\S-1-5-21-1-2-3-1001\moongazer.exe"</Command>"#
            ));
            assert_eq!(
                launch.task_name(Some(client)),
                format!(r"\Moongazer\io.example.test S-1-5-21-1-2-3-1001 launch {client}")
            );
        }
    }

    #[test]
    fn folders_with_anything_but_grants_in_them_are_not_locked() {
        let root = tempfile::tempdir().unwrap();
        let top = root.path().join("Moongazer");
        assert_eq!(foreign(&top, 0).unwrap(), None);
        let app = top.join("io.example.test");
        let user = app.join("S-1-5-21-1-2-3-1001");
        fs::create_dir_all(&user).unwrap();
        fs::write(user.join(EXE), b"").unwrap();
        fs::write(user.join(GAMES), b"").unwrap();
        assert_eq!(foreign(&top, 0).unwrap(), None);
        // A copy right in the app's folder, not in a user's.
        fs::write(app.join(EXE), b"").unwrap();
        assert_eq!(foreign(&top, 0).unwrap(), Some(app.clone()));
        fs::remove_file(app.join(EXE)).unwrap();
        fs::write(user.join("portable"), b"").unwrap();
        assert_eq!(foreign(&top, 0).unwrap(), Some(user.clone()));
        fs::remove_file(user.join("portable")).unwrap();
        // The app unzipped into Program Files\Moongazer: its folder is named,
        // not the data folder in it, though that comes first.
        fs::create_dir(top.join("app-data")).unwrap();
        fs::write(top.join("app-data").join("moongazer.db"), b"").unwrap();
        assert_eq!(foreign(&top, 0).unwrap(), Some(top.join("app-data")));
        fs::write(top.join(EXE), b"").unwrap();
        assert_eq!(foreign(&top, 0).unwrap(), Some(top));
    }

    #[test]
    fn task_files_are_utf16_with_a_byte_order_mark() {
        assert_eq!(utf16("<a"), [0xff, 0xfe, b'<', 0, b'a', 0]);
    }
}
