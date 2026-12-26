// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The app's end of the capture mode: starting it, by its task or elevated,
//! its two pipes, and the thread that reads what it reports.

use std::fs::File;
use std::hash::{BuildHasher, RandomState};
use std::io;
use std::os::windows::io::OwnedHandle;
use std::sync::Arc;
use std::sync::mpsc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use anyhow::{Context, anyhow, bail};

use super::grant::{self, AUTHORIZE_ARG, Grant, State};
use super::helper::{ARG, PIPE_PREFIX};
use super::ipc::{Command, PROTOCOL, Report};
use crate::win;
use crate::win::capture::{self as sys, ElevateError, PipeEnd, Started};

/// From the end of the elevation prompt, or from starting the task, to the
/// capture mode opening its pipes, the first thing it does.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

pub enum LinkError {
    /// The user said no to the elevation prompt.
    Declined,
    Failed(anyhow::Error),
}

impl From<anyhow::Error> for LinkError {
    fn from(err: anyhow::Error) -> Self {
        Self::Failed(err)
    }
}

/// A running capture mode.
pub struct Link {
    process: Started,
    down: File,
    reader: Option<JoinHandle<()>>,
}

impl Link {
    pub fn open_local(
        deliver: impl FnMut(Option<Report>) + Send + 'static,
    ) -> Result<Self, LinkError> {
        use std::process::{Command, Stdio};

        let exe = std::env::current_exe().context("finding this exe")?;
        let name = format!(
            "{PIPE_PREFIX}{}-{:016x}",
            std::process::id(),
            RandomState::new().hash_one(Instant::now())
        );
        let up = sys::create_pipe(&format!("{name}-up"), PipeEnd::Inbound)
            .context("creating the pipe from the capture mode")?;
        let down = sys::create_pipe(&format!("{name}-down"), PipeEnd::Outbound)
            .context("creating the pipe to the capture mode")?;
        let child = Command::new(exe)
            .args([ARG, &name])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .context("starting the capture mode")?;
        let process = Started {
            pid: child.id(),
            process: child.into(),
        };
        let (up, down) = connect(Some(&process.process), up, down)?;
        opened_by(process.pid, &up, &down)?;
        Self::connected(process, up, down, deliver)
    }

    /// Unattended callers must never fall back to a UAC prompt.
    #[allow(dead_code)]
    pub fn open_granted(
        grant: &Grant,
        deliver: impl FnMut(Option<Report>) + Send + 'static,
    ) -> Result<Self, LinkError> {
        if !matches!(grant.state(), Ok(State::Ready)) {
            return Err(LinkError::Declined);
        }
        let (process, up, down) = open_task(grant)?;
        Self::connected(process, up, down, deliver)
    }

    /// Starts the capture mode and connects to it. With `grant`, through its
    /// task when that is ready; else (or when the task fails) elevated, which
    /// also authorizes the task. Blocks while the user answers the elevation
    /// prompt (owned by the window `owner`). Every report then goes to
    /// `deliver` on a reader thread, and `None` once the pipe closed.
    pub fn open(
        owner: Option<isize>,
        grant: Option<&Grant>,
        deliver: impl FnMut(Option<Report>) + Send + 'static,
    ) -> Result<Self, LinkError> {
        let mut authorize = grant;
        if let Some(grant) = grant {
            match grant.state() {
                Ok(State::Ready) => match open_task(grant) {
                    Ok((process, up, down)) => {
                        tracing::info!("capture mode connected through its task");
                        return Self::connected(process, up, down, deliver);
                    }
                    Err(err) => tracing::warn!(
                        error = %format!("{err:#}"),
                        "starting the capture mode through its task failed"
                    ),
                },
                Ok(state) => tracing::info!(?state, "the sync helper gets authorized"),
                Err(err) => {
                    tracing::warn!(error = %format!("{err:#}"), "reading the grant failed");
                    authorize = None;
                }
            }
        }

        let exe = std::env::current_exe().context("finding this exe")?;
        // The PID keeps two apps apart; the random part keeps another
        // program from making the pipe first under a name it guessed.
        let name = format!(
            "{PIPE_PREFIX}{}-{:016x}",
            std::process::id(),
            RandomState::new().hash_one(Instant::now())
        );
        let up = sys::create_pipe(&format!("{name}-up"), PipeEnd::Inbound)
            .context("creating the pipe from the capture mode")?;
        let down = sys::create_pipe(&format!("{name}-down"), PipeEnd::Outbound)
            .context("creating the pipe to the capture mode")?;

        let mut parameters = format!("{ARG} {name}");
        if let Some(grant) = authorize {
            parameters.push_str(&format!(" {AUTHORIZE_ARG} {}", grant.identifier()));
        }
        let process = sys::run_elevated(&exe, &parameters, owner).map_err(|err| match err {
            ElevateError::Declined => LinkError::Declined,
            ElevateError::Failed(err) => {
                LinkError::Failed(anyhow!(err).context("starting the capture mode"))
            }
        })?;
        let (up, down) = connect(Some(&process.process), up, down)?;
        opened_by(process.pid, &up, &down)?;
        tracing::info!("capture mode connected");
        Self::connected(process, up, down, deliver)
    }

    fn connected(
        process: Started,
        up: OwnedHandle,
        down: OwnedHandle,
        deliver: impl FnMut(Option<Report>) + Send + 'static,
    ) -> Result<Self, LinkError> {
        let up = File::from(up);
        let reader = std::thread::Builder::new()
            .name("moongazer-capture-pipe".to_owned())
            .spawn(move || read_reports(up, deliver))
            .context("starting the pipe reader")?;
        Ok(Self {
            process,
            down: File::from(down),
            reader: Some(reader),
        })
    }

    pub fn send(&mut self, command: &Command) -> io::Result<()> {
        command.write(&mut self.down)
    }

    /// The capture mode's exit code once it has exited.
    pub fn exit_code(&self) -> Option<u32> {
        sys::exit_code(&self.process.process, Duration::ZERO)
    }

    /// Says goodbye and waits up to `wait` for the capture mode to exit;
    /// true when it did. Closing the pipe tells it the same if the goodbye
    /// does not get through.
    pub fn close(mut self, wait: Duration) -> bool {
        let _ = self.send(&Command::Bye);
        let exited = sys::exit_code(&self.process.process, wait).is_some();
        drop(self.down);
        if exited && let Some(reader) = self.reader.take() {
            // The pipe closed with the process, so the reader is done.
            let _ = reader.join();
        }
        exited
    }
}

/// Starts the capture mode through its task, which runs the copy in Program
/// Files, and checks that the process on the other end of its pipes runs
/// that copy.
fn open_task(grant: &Grant) -> anyhow::Result<(Started, OwnedHandle, OwnedHandle)> {
    let name = grant::task_pipe(grant.identifier(), win::grant::session_id()?);
    let up = sys::create_pipe(&format!("{name}-up"), PipeEnd::Inbound)
        .context("creating the pipe from the capture mode")?;
    let down = sys::create_pipe(&format!("{name}-down"), PipeEnd::Outbound)
        .context("creating the pipe to the capture mode")?;
    grant.run_task()?;
    let (up, down) = connect(None, up, down).map_err(|err| match err {
        LinkError::Failed(err) => err,
        LinkError::Declined => anyhow!("declined"),
    })?;
    let pid = sys::pipe_client_pid(&up).context("asking who opened the pipe")?;
    let (process, image) = win::grant::open_process(pid).context("opening the capture mode")?;
    if !image
        .as_os_str()
        .eq_ignore_ascii_case(grant.exe()?.as_os_str())
    {
        bail!("a process other than the sync helper's copy opened its pipe");
    }
    opened_by(pid, &up, &down)?;
    Ok((Started { process, pid }, up, down))
}

/// Checks that process `pid` opened both pipes.
fn opened_by(pid: u32, up: &OwnedHandle, down: &OwnedHandle) -> anyhow::Result<()> {
    for pipe in [up, down] {
        let client = sys::pipe_client_pid(pipe).context("asking who opened the pipe")?;
        if client != pid {
            bail!("a process other than the capture mode opened its pipe");
        }
    }
    Ok(())
}

/// Waits until the capture mode has opened both pipes, or `process` (when
/// known) exited.
fn connect(
    process: Option<&OwnedHandle>,
    up: OwnedHandle,
    down: OwnedHandle,
) -> Result<(OwnedHandle, OwnedHandle), LinkError> {
    let exited = || process.and_then(|process| sys::exit_code(process, Duration::ZERO));
    let up = Arc::new(up);
    let down = Arc::new(down);
    let (done, result) = mpsc::channel();
    let waiting = {
        let (up, down) = (up.clone(), down.clone());
        std::thread::Builder::new()
            .name("moongazer-capture-connect".to_owned())
            .spawn(move || {
                let _ = done.send(sys::connect_pipe(&up).and_then(|()| sys::connect_pipe(&down)));
            })
            .context("starting the pipe connection")?
    };

    let deadline = Instant::now() + CONNECT_TIMEOUT;
    let outcome = loop {
        match result.recv_timeout(Duration::from_millis(100)) {
            Ok(outcome) => break Some(outcome),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break None,
        }
        if Instant::now() >= deadline || exited().is_some() {
            // A cancel that lands just before the wait begins cancels
            // nothing, so it is sent again until the waiting thread is done.
            loop {
                sys::cancel_io(&up);
                sys::cancel_io(&down);
                match result.recv_timeout(Duration::from_millis(100)) {
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
            break None;
        }
    };
    let _ = waiting.join();
    let exited = exited();
    match outcome {
        Some(Ok(())) => {}
        Some(Err(err)) => {
            return Err(anyhow!(err)
                .context(format!(
                    "connecting to the capture mode (exit code {exited:?})"
                ))
                .into());
        }
        None => {
            return Err(
                anyhow!("the capture mode did not connect in time (exit code {exited:?})").into(),
            );
        }
    }
    let up = Arc::into_inner(up).context("the pipe is still shared")?;
    let down = Arc::into_inner(down).context("the pipe is still shared")?;
    Ok((up, down))
}

/// Delivers every report, the first of which must be a hello in this build's
/// protocol, then `None`.
fn read_reports(up: File, mut deliver: impl FnMut(Option<Report>)) {
    let mut up = io::BufReader::with_capacity(256 * 1024, up);
    match Report::read(&mut up) {
        Ok(Some(Report::Hello { protocol })) if protocol == PROTOCOL => {}
        Ok(Some(Report::Hello { protocol })) => {
            tracing::warn!(
                protocol,
                expected = PROTOCOL,
                "the capture mode is from another build"
            );
            deliver(None);
            return;
        }
        _ => {
            tracing::warn!("the capture mode did not say hello");
            deliver(None);
            return;
        }
    }
    loop {
        match Report::read(&mut up) {
            Ok(Some(report)) => deliver(Some(report)),
            Ok(None) => break,
            Err(err) => {
                tracing::warn!(error = %err, "reading from the capture mode failed");
                break;
            }
        }
    }
    deliver(None);
}
