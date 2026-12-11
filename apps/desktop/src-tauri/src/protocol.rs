// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! Native activation of the registered Windows moongazer: URI scheme.
//! Never pass the raw callback to a webview, the log, or another command.

use std::ffi::OsStr;
use std::io;
use std::path::{Component, Path, Prefix};

use winreg::RegKey;
use winreg::enums::{
    HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_CREATED_NEW_KEY,
};

const CALLBACK: &str = "moongazer://oauth/hutao/callback";
const FLAG: &str = "--oauth-callback";
const CLASSES: &str = r"Software\Classes\moongazer";
const OPEN_COMMAND: &str = r"shell\open\command";
const OWNER: &str = "MoongazerManagedProtocol";
const OWNER_VALUE: &str = "moongazer-v1";
const COMMAND_SUFFIX: &str = r#"" --oauth-callback "%1""#;

fn absent<T>(result: io::Result<T>) -> io::Result<Option<T>> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn read_command(key: &RegKey) -> io::Result<Option<String>> {
    absent(
        key.open_subkey(OPEN_COMMAND)
            .and_then(|command| command.get_value("")),
    )
}

fn may_repair(
    current: Option<&str>,
    expected: &str,
    owned: bool,
    is_missing: impl FnOnce(&Path) -> bool,
) -> bool {
    if current.is_some_and(|command| command.eq_ignore_ascii_case(expected)) {
        return true;
    }
    if !owned {
        return false;
    }
    let Some(current) = current else { return true };
    let Some(executable) = current
        .strip_prefix('"')
        .and_then(|s| s.strip_suffix(COMMAND_SUFFIX))
    else {
        return false;
    };
    let path = Path::new(executable);
    // Do not probe UNC paths or a registration with unverified command syntax.
    path.is_absolute()
        && matches!(
            path.components().next(),
            Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_))
        )
        && path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
        && is_missing(path)
}

fn write_registration(key: &RegKey, command: &str) -> io::Result<()> {
    // Mark our key before writing optional values, so a partial write can be repaired.
    key.set_value(OWNER, &OWNER_VALUE)?;
    key.set_value("", &"URL:Moongazer Protocol")?;
    key.create_subkey(OPEN_COMMAND)?.0.set_value("", &command)?;
    key.set_value("URL Protocol", &"")
}

/// Claim the scheme only when starting browser login. Repair only a verified
/// current copy or a marked incomplete/stale per-user Moongazer registration.
pub(crate) fn ensure_registered() -> io::Result<()> {
    let exe = std::env::current_exe()?;
    let exe = exe.to_str().ok_or(io::ErrorKind::InvalidData)?;
    let command = format!(r#""{exe}{COMMAND_SUFFIX}"#);
    let classes = RegKey::predef(HKEY_CLASSES_ROOT);
    let user = RegKey::predef(HKEY_CURRENT_USER);
    if let Some(merged) = absent(classes.open_subkey("moongazer"))? {
        let conflict = || io::Error::from(io::ErrorKind::AlreadyExists);
        let existing = read_command(&merged).map_err(|_| conflict())?;
        if existing
            .as_deref()
            .is_some_and(|value| value.eq_ignore_ascii_case(&command))
            && merged.get_value::<String, _>("URL Protocol").is_ok()
        {
            return Ok(());
        }
        let key = user
            .open_subkey_with_flags(CLASSES, KEY_READ | KEY_WRITE)
            .map_err(|_| conflict())?;
        let per_user = read_command(&key).map_err(|_| conflict())?;
        let owned = key
            .get_value::<String, _>(OWNER)
            .is_ok_and(|v| v == OWNER_VALUE);
        // A per-user repair must not override a different effective handler
        // contributed by the merged classes view.
        if per_user != existing
            || !may_repair(per_user.as_deref(), &command, owned, |path| {
                path.metadata()
                    .is_err_and(|error| error.kind() == io::ErrorKind::NotFound)
            })
        {
            return Err(conflict());
        }
        return write_registration(&key, &command);
    }
    let (key, disposition) = user.create_subkey(CLASSES)?;
    if disposition != REG_CREATED_NEW_KEY {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    write_registration(&key, &command)
}

/// Tauri's updater reuses its managed startup arguments when it relaunches the
/// app. An OAuth activation is a one-shot secret, not a restart argument, and
/// an app the user restarts shows its window even if Windows started it.
pub(crate) fn restart_env(mut env: tauri::Env) -> tauri::Env {
    if env.args_os.get(1).is_some_and(|arg| arg == FLAG) || crate::startup::launched(&env.args_os) {
        env.args_os.truncate(1);
    }
    env
}

/// Both the Windows command line and single-instance forwarding include argv[0].
/// The fixed flag precedes the URL even if an external caller supplies quotes.
pub(crate) fn dispatch<S: AsRef<OsStr>>(
    app: &tauri::AppHandle,
    args: impl IntoIterator<Item = S>,
) -> bool {
    dispatch_to(args, |url| crate::hutao::cloud::handle_callback(app, url))
}

fn dispatch_to<S: AsRef<OsStr>>(
    args: impl IntoIterator<Item = S>,
    deliver: impl FnOnce(&str),
) -> bool {
    if let Some(url) = callback_arg(args) {
        deliver(&url);
        true
    } else {
        false
    }
}

fn callback_arg<S: AsRef<OsStr>>(args: impl IntoIterator<Item = S>) -> Option<String> {
    let mut args = args.into_iter().skip(1);
    if args.next()?.as_ref() != FLAG {
        return None;
    }
    let arg = args.next()?;
    let url = arg.as_ref().to_str()?;
    let query = url.strip_prefix(CALLBACK)?.strip_prefix('?')?;
    if args.next().is_some()
        || query.is_empty()
        || url.len() > 8192
        || url
            .bytes()
            .any(|b| b <= b' ' || b >= 0x7f || matches!(b, b'#' | b'"' | b'\\'))
    {
        return None;
    }
    Some(url.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn receives_the_same_shape_at_startup_and_when_forwarded() {
        let url = "moongazer://oauth/hutao/callback?code=test%2Bcode&state=test";
        let mut delivered = Vec::new();
        assert!(dispatch_to(["App.exe", FLAG, url], |url| delivered.push(url.to_owned())));
        let denied = "moongazer://oauth/hutao/callback?state=test&error=access_denied";
        let forwarded = ["App.exe", FLAG, denied].map(str::to_owned);
        assert!(dispatch_to(forwarded, |url| delivered.push(url.to_owned())));
        assert!(!dispatch_to(["App.exe", FLAG, "other"], |_| unreachable!()));
        assert_eq!(delivered, [url, denied]);
    }

    #[test]
    fn only_recognized_registrations_can_be_repaired() {
        let matching = format!(r#""C:\New\Moongazer.exe{COMMAND_SUFFIX}"#);
        let stale = format!(r#""C:\Old\Moongazer.exe{COMMAND_SUFFIX}"#);
        let shared = format!(r#""\\host\path\Moongazer.exe{COMMAND_SUFFIX}"#);
        assert!(may_repair(
            Some(&matching),
            &matching,
            false,
            |_| unreachable!()
        ));
        assert!(may_repair(None, &matching, true, |_| unreachable!()));
        assert!(!may_repair(None, &matching, false, |_| unreachable!()));
        assert!(!may_repair(
            Some(&stale),
            &matching,
            false,
            |_| unreachable!()
        ));
        assert!(!may_repair(Some(&stale), &matching, true, |_| false));
        assert!(may_repair(Some(&stale), &matching, true, |_| true));
        assert!(!may_repair(
            Some(&shared),
            &matching,
            true,
            |_| unreachable!()
        ));
        assert!(!may_repair(
            Some("other command"),
            &matching,
            true,
            |_| unreachable!()
        ));
    }

    #[test]
    fn an_updater_restart_never_carries_the_callback() {
        let mut env = tauri::Env::default();
        env.args_os = ["App.exe", FLAG, "private"].map(Into::into).to_vec();
        assert_eq!(restart_env(env).args_os, [OsStr::new("App.exe")]);
    }

    #[test]
    fn an_updater_restart_shows_the_window() {
        let mut env = tauri::Env::default();
        env.args_os = ["App.exe", "--autostart"].map(Into::into).to_vec();
        assert_eq!(restart_env(env).args_os, [OsStr::new("App.exe")]);
    }

    #[test]
    fn ignores_other_commands_and_unexpected_urls() {
        let url = "moongazer://oauth/hutao/callback?code=test&state=test";
        assert!(callback_arg(["App.exe"]).is_none());
        assert!(callback_arg(["App.exe", "--something-else", url]).is_none());
        assert!(callback_arg(["App.exe", FLAG, url, "extra"]).is_none());
        for wrong in [
            "moongazer://oauth.evil/hutao/callback?code=x",
            "moongazer://oauth@other/hutao/callback?code=x",
            "moongazer://oauth:99/hutao/callback?code=x",
            "moongazer://oauth/hutao/callback/other?code=x",
            "moongazer://oauth/hutao/callback?code=x#fragment",
            "moongazer://oauth/hutao/callback?code=x\n",
            "moongazer://oauth/hutao/callback?",
        ] {
            assert!(callback_arg(["App.exe", FLAG, wrong]).is_none());
        }
    }
}
