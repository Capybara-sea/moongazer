// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! Native activation of the registered Windows moongazer: URI scheme.
//! Never pass the raw callback to a webview, the log, or another command.

use std::ffi::OsStr;

pub(crate) mod registration;
pub(crate) use registration::ensure_registered;

const CALLBACK: &str = "moongazer://oauth/hutao/callback";
const FLAG: &str = "--oauth-callback";

/// Tauri's updater reuses its managed startup arguments when it relaunches the
/// app. An OAuth activation is a one-shot secret, not a restart argument.
pub(crate) fn restart_env(mut env: tauri::Env) -> tauri::Env {
    if env.args_os.get(1).is_some_and(|arg| arg == FLAG) {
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
    fn an_updater_restart_never_carries_the_callback() {
        let mut env = tauri::Env::default();
        env.args_os = ["App.exe", FLAG, "private"].map(Into::into).to_vec();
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
