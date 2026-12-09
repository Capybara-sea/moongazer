// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

//! Settings and OAuth use the same read-only inspection. Only the settings
//! command can supply a confirmed previous executable for a live-copy switch.

use std::io;
use std::path::{Component, Path, Prefix};

use serde::Serialize;
use winreg::RegKey;
use winreg::enums::{
    HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_CREATED_NEW_KEY,
};

const SCHEME: &str = "moongazer";
const CLASSES: &str = r"Software\Classes\moongazer";
const CHOICE: &str =
    r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\moongazer\UserChoice";
const OPEN: &str = r"shell\open\command";
const OWNER: &str = "MoongazerManagedProtocol";
const MARK: &str = "moongazer-v1";
const SUFFIX: &str = r#"" --oauth-callback "%1""#;

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Association {
    Missing,
    Current,
    Repair { path: Option<String> },
    OtherCopy { path: String },
    Conflict,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProtocolStatus {
    association: Association,
    current_path: String,
    portable: bool,
}

fn optional<T>(result: io::Result<T>) -> io::Result<Option<T>> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn command(key: &RegKey) -> io::Result<Option<String>> {
    optional(key.open_subkey(OPEN).and_then(|k| k.get_value("")))
}

// Only expose/probe a single local executable in our known command syntax.
// In particular, never probe UNC or device paths supplied by another handler.
fn local_exe(command: &str) -> Option<&str> {
    let exe = command.strip_prefix('"')?.strip_suffix(SUFFIX)?;
    let path = Path::new(exe);
    (!exe.contains('"') && !exe.chars().any(char::is_control) && path.is_absolute()
        && matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
        && path.extension()?.eq_ignore_ascii_case("exe")).then_some(exe)
}

fn current_path() -> io::Result<String> {
    std::env::current_exe()?
        .into_os_string()
        .into_string()
        .map_err(|_| io::ErrorKind::InvalidData.into())
}

struct Registry {
    classes: RegKey,
    user: RegKey,
}

impl Registry {
    fn windows() -> Self {
        Self {
            classes: RegKey::predef(HKEY_CLASSES_ROOT),
            user: RegKey::predef(HKEY_CURRENT_USER),
        }
    }

    fn inspect(&self, exe: &str) -> io::Result<Association> {
        use Association::*;
        // An explicit Windows choice takes precedence over the merged class.
        if let Some(choice) = optional(self.user.open_subkey(CHOICE))? {
            let prog_id: String = choice.get_value("ProgId")?;
            if !prog_id.eq_ignore_ascii_case(SCHEME) {
                return Ok(Conflict);
            }
        }
        let Some(merged) = optional(self.classes.open_subkey(SCHEME))? else {
            return Ok(Missing);
        };
        if let Some(shell) = optional(merged.open_subkey("shell"))?
            && optional(shell.get_value::<String, _>(""))?
                .is_some_and(|verb| !verb.is_empty() && !verb.eq_ignore_ascii_case("open"))
        {
            return Ok(Conflict);
        }
        if let Some(open) = optional(merged.open_subkey(OPEN))?
            && optional(open.get_raw_value("DelegateExecute"))?.is_some()
        {
            return Ok(Conflict);
        }
        if optional(merged.open_subkey(r"shell\open\ddeexec"))?.is_some()
            || optional(merged.open_subkey(r"shell\open"))?
                .map(|verb| optional(verb.get_raw_value("ExplorerCommandHandler")))
                .transpose()?
                .flatten()
                .is_some()
        {
            return Ok(Conflict);
        }
        let effective = command(&merged)?;
        let expected = format!(r#""{exe}{SUFFIX}"#);
        let same = effective
            .as_deref()
            .is_some_and(|v| v.eq_ignore_ascii_case(&expected));
        if same && optional(merged.get_value::<String, _>("URL Protocol"))?.is_some() {
            return Ok(Current);
        }
        let Some(key) = optional(self.user.open_subkey(CLASSES))? else {
            return Ok(Conflict);
        };
        if command(&key)? != effective {
            return Ok(Conflict);
        }
        if same {
            return Ok(Repair {
                path: Some(exe.to_owned()),
            });
        }
        if optional(key.get_value::<String, _>(OWNER))?.as_deref() != Some(MARK) {
            return Ok(Conflict);
        }
        let Some(value) = effective else {
            return Ok(Repair { path: None });
        };
        let Some(path) = local_exe(&value) else {
            return Ok(Conflict);
        };
        match optional(std::fs::metadata(path))? {
            None => Ok(Repair {
                path: Some(path.into()),
            }),
            Some(m) if m.is_file() => Ok(OtherCopy { path: path.into() }),
            Some(_) => Ok(Conflict),
        }
    }

    fn register(&self, exe: &str, confirmed: Option<&str>) -> io::Result<bool> {
        use Association::*;
        let conflict = || io::Error::from(io::ErrorKind::AlreadyExists);
        // Inspect anew, including after the confirmation dialog. Its argument
        // identifies the OLD copy; it can never choose a registration target.
        let key = match (self.inspect(exe)?, confirmed) {
            (Current, None) => return Ok(false),
            (Missing, None) => {
                let (key, disposition) = self.user.create_subkey(CLASSES)?;
                if disposition != REG_CREATED_NEW_KEY {
                    return Err(conflict());
                }
                key
            }
            (Repair { .. }, None) => self
                .user
                .open_subkey_with_flags(CLASSES, KEY_READ | KEY_WRITE)?,
            (OtherCopy { path }, Some(old)) if path == old => self
                .user
                .open_subkey_with_flags(CLASSES, KEY_READ | KEY_WRITE)?,
            _ => return Err(conflict()),
        };
        key.set_value(OWNER, &MARK)?;
        key.set_value("", &"URL:Moongazer Protocol")?;
        key.create_subkey(OPEN)?
            .0
            .set_value("", &format!(r#""{exe}{SUFFIX}"#))?;
        key.set_value("URL Protocol", &"")?;
        if self.inspect(exe)? != Current {
            return Err(conflict());
        }
        Ok(true)
    }
}

fn register(confirmed: Option<&str>) -> io::Result<()> {
    if Registry::windows().register(&current_path()?, confirmed)? {
        crate::win::protocol::notify_association_changed();
    }
    Ok(())
}

pub(crate) fn ensure_registered() -> io::Result<()> {
    register(None)
}

#[tauri::command]
pub(crate) async fn protocol_status(
    mode: tauri::State<'_, crate::portable::Mode>,
) -> Result<ProtocolStatus, String> {
    let exe = current_path().map_err(|e| e.to_string())?;
    let association = Registry::windows()
        .inspect(&exe)
        .map_err(|e| e.to_string())?;
    Ok(ProtocolStatus {
        association,
        current_path: exe,
        portable: mode.portable,
    })
}

#[tauri::command]
pub(crate) async fn register_protocol(confirmed_path: Option<String>) -> Result<(), String> {
    register(confirmed_path.as_deref()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests;
