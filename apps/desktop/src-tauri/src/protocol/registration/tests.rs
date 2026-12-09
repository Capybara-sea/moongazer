// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

use super::*;

struct Fixture {
    root: String,
    registry: Registry,
    dir: tempfile::TempDir,
}

impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let root = format!(
            r"Software\Moongazer-Protocol-Test-{}-{}",
            std::process::id(),
            dir.path().file_name().unwrap().to_string_lossy()
        );
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (user, disposition) = hkcu.create_subkey(&root).unwrap();
        assert_eq!(disposition, REG_CREATED_NEW_KEY);
        let classes = user.create_subkey(r"Software\Classes").unwrap().0;
        Self {
            root,
            registry: Registry { classes, user },
            dir,
        }
    }
    fn exe(&self, name: &str) -> String {
        self.dir.path().join(name).to_str().unwrap().to_owned()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        RegKey::predef(HKEY_CURRENT_USER)
            .delete_subkey_all(&self.root)
            .unwrap();
    }
}

#[test]
fn moved_portable_and_coexisting_copies() {
    let f = Fixture::new();
    let r = &f.registry;
    let old = f.exe("installed app.exe");
    let new = f.exe("\u{4fbf}\u{643a} app.exe");
    std::fs::write(&old, []).unwrap();
    std::fs::write(&new, []).unwrap();
    assert_eq!(r.inspect(&old).unwrap(), Association::Missing);
    assert!(r.user.open_subkey(CLASSES).is_err());
    r.register(&old, None).unwrap();
    r.register(&old, None).unwrap();
    assert_eq!(
        r.inspect(&new).unwrap(),
        Association::OtherCopy { path: old.clone() }
    );
    assert!(r.register(&new, None).is_err()); // Login cannot take over.
    assert!(r.register(&new, Some(&new)).is_err());
    r.register(&new, Some(&old)).unwrap();
    assert_eq!(r.inspect(&new).unwrap(), Association::Current);
    assert!(r.register(&new, Some(&old)).is_err()); // Stale dialog.
    std::fs::remove_file(&new).unwrap();
    assert_eq!(
        r.inspect(&old).unwrap(),
        Association::Repair {
            path: Some(new.clone())
        }
    );
    assert!(r.register(&old, Some(&new)).is_err()); // Disappeared while dialog was open.
    r.register(&old, None).unwrap();
    let key = r
        .user
        .open_subkey_with_flags(CLASSES, KEY_READ | KEY_WRITE)
        .unwrap();
    key.delete_value("URL Protocol").unwrap();
    assert!(matches!(
        r.inspect(&old).unwrap(),
        Association::Repair { .. }
    ));
    r.register(&old, None).unwrap();
    assert_eq!(
        command(&key).unwrap().unwrap(),
        format!(r#""{old}{SUFFIX}"#)
    );
}

// Ask the actual Windows shell to launch a harmless executable. Passing an
// explicit private class keeps the user's real protocol association untouched.
#[test]
#[ignore = "launches a Windows shell process"]
fn shell_launches_the_selected_copy_after_switch_and_move() {
    let f = Fixture::new();
    let installed = f.exe("installed copy.exe");
    let portable = f.exe("portable \u{671b}\u{6708}.exe");
    let moved = f.exe("moved portable.exe");
    let probe = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap())
        .join(r"System32\where.exe");
    std::fs::copy(&probe, &installed).unwrap();
    std::fs::copy(&probe, &portable).unwrap();
    let r = &f.registry;
    let launch = |expected: &str| {
        let key = r.user.open_subkey(CLASSES).unwrap();
        assert_eq!(
            crate::win::protocol::launch_test_class(&key),
            Path::new(expected)
        );
    };
    r.register(&installed, None).unwrap();
    launch(&installed);
    r.register(&portable, Some(&installed)).unwrap();
    launch(&portable);
    std::fs::rename(&portable, &moved).unwrap();
    r.register(&moved, None).unwrap();
    launch(&moved);
}

#[test]
fn malformed_foreign_and_overridden_handlers_stay_untouched() {
    let f = Fixture::new();
    let r = &f.registry;
    let exe = f.exe("app.exe");
    let key = r.user.create_subkey(CLASSES).unwrap().0;
    assert_eq!(r.inspect(&exe).unwrap(), Association::Conflict);
    key.set_value(OWNER, &MARK).unwrap();
    assert_eq!(r.inspect(&exe).unwrap(), Association::Repair { path: None });
    let open = key.create_subkey(OPEN).unwrap().0;
    for value in [
        r#""\\server\app.exe" --oauth-callback "%1""#,
        r#""C:\app.exe" --extra "other.exe" --oauth-callback "%1""#,
        "unknown",
    ] {
        open.set_value("", &value).unwrap();
        assert_eq!(r.inspect(&exe).unwrap(), Association::Conflict);
        assert!(r.register(&exe, None).is_err());
        assert_eq!(command(&key).unwrap().as_deref(), Some(value));
    }
    open.set_value("", &42u32).unwrap();
    assert!(r.inspect(&exe).is_err()); // Unreadable as a command, never "missing".
    open.set_value("", &format!(r#""{exe}{SUFFIX}"#)).unwrap();
    r.register(&exe, None).unwrap();
    r.user
        .create_subkey(CHOICE)
        .unwrap()
        .0
        .set_value("ProgId", &"Another.App")
        .unwrap();
    assert_eq!(r.inspect(&exe).unwrap(), Association::Conflict);
    assert!(r.register(&exe, None).is_err());
}
