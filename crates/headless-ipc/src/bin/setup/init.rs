// SPDX-License-Identifier: MIT

use std::io::{self, Write};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, ExitCode, Stdio};

use windows_sys::Win32::UI::WindowsAndMessaging::{
    HWND_BROADCAST, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_SETTINGCHANGE,
};

pub const HELP: &str = "Usage: moongazer-cli init [--wsl [DISTRO]]

Add this executable's directory to the current Windows user's PATH.

Options:
  --wsl [DISTRO]  Install a launcher in ~/.local/bin in the default or named WSL distro
  -h, --help      Print help
";

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const SET_PATH: &str = include_str!("set-path.ps1");
const INSTALL_WSL: &str = include_str!("install-wsl.sh");

#[allow(unsafe_code)]
fn add_to_path(directory: &Path) -> io::Result<()> {
    let status = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", SET_PATH])
        .env("MOONGAZER_INIT_DIR", directory)
        .status()?;
    if !status.success() {
        return Err(io::Error::other("could not update the Windows user PATH"));
    }
    let setting: Vec<_> = "Environment\0".encode_utf16().collect();
    // The string is valid for the duration of this synchronous broadcast.
    unsafe {
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            0,
            setting.as_ptr() as isize,
            SMTO_ABORTIFHUNG,
            100,
            std::ptr::null_mut(),
        );
    }
    Ok(())
}

fn install_wsl(executable: &Path, distro: Option<&str>) -> io::Result<()> {
    let mut command = Command::new("wsl.exe");
    if let Some(distro) = distro {
        command.args(["--distribution", distro]);
    }
    let mut child = command
        .args(["--exec", "bash", "-s", "--"])
        .arg(executable)
        .stdin(Stdio::piped())
        .spawn()?;
    let script = INSTALL_WSL.replace("\r\n", "\n");
    let written = child
        .stdin
        .take()
        .ok_or_else(|| io::Error::other("could not open WSL stdin"))?
        .write_all(script.as_bytes());
    let status = child.wait()?;
    if !status.success() {
        return Err(io::Error::other(
            "WSL launcher setup failed. Check that the distribution is installed and has Bash.",
        ));
    }
    written
}

pub fn run(args: &[String]) -> ExitCode {
    let wsl = match args {
        [] => None,
        [flag] if flag == "--wsl" => Some(None),
        [flag, distro] if flag == "--wsl" && !distro.is_empty() && !distro.starts_with('-') => {
            Some(Some(distro.as_str()))
        }
        _ => {
            eprintln!("moongazer-cli init: invalid arguments\n{HELP}");
            return ExitCode::from(2);
        }
    };
    let result = (|| -> io::Result<()> {
        let executable = std::env::current_exe()?;
        let directory = executable
            .parent()
            .ok_or_else(|| io::Error::other("missing executable directory"))?;
        add_to_path(directory)?;
        println!("Windows PATH: reopen your terminal to use moongazer-cli");
        if let Some(distro) = wsl {
            install_wsl(&executable, distro)?;
        }
        Ok(())
    })();
    if let Err(error) = result {
        eprintln!("moongazer-cli init: {error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
