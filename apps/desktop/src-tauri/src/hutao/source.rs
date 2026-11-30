// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

use rusqlite::{Connection, OpenFlags};
use sha2::{Digest, Sha256};

use super::ImportError;

pub(super) const DB_FILE: &str = "Userdata.db";
const FILES: [&str; 3] = [DB_FILE, "Userdata.db-wal", "Userdata.db-journal"];

pub(super) fn has_database(dir: &Path) -> bool {
    dir.join(DB_FILE).is_file()
}

/// Open SQLite only on a private copy. A WAL index is rebuilt there from the
/// original WAL and the original directory never sees SQLite's locks or files.
pub(super) fn with_copy<T>(
    dir: &Path,
    read: impl FnOnce(&Connection) -> Result<T, ImportError>,
) -> Result<T, ImportError> {
    for _ in 0..3 {
        let Some(before) = manifest(dir)? else {
            return Err(ImportError::MissingDatabase);
        };
        let copy = tempfile::tempdir().map_err(|_| ImportError::CopyFailed)?;
        let copied = copy_files(dir, copy.path(), &before);
        if manifest(dir)?.as_ref() != Some(&before) {
            continue;
        }
        copied?;
        if manifest(copy.path())?.as_ref() != Some(&before) {
            continue;
        }
        let connection = Connection::open_with_flags(
            copy.path().join(DB_FILE),
            OpenFlags::SQLITE_OPEN_READ_WRITE,
        )
        .map_err(|_| ImportError::InvalidDatabase)?;
        connection
            .execute_batch("PRAGMA trusted_schema = OFF")
            .map_err(|_| ImportError::InvalidDatabase)?;
        let check: String = connection
            .query_row("PRAGMA quick_check(1)", [], |row| row.get(0))
            .map_err(|_| ImportError::InvalidDatabase)?;
        if check != "ok" {
            return Err(ImportError::InvalidDatabase);
        }
        return read(&connection);
    }
    Err(ImportError::SourceChanged)
}

type Manifest = [Option<[u8; 32]>; FILES.len()];

fn manifest(dir: &Path) -> Result<Option<Manifest>, ImportError> {
    let mut hashes = [None; FILES.len()];
    for (slot, name) in hashes.iter_mut().zip(FILES) {
        *slot = match fingerprint(&dir.join(name)) {
            Ok(hash) => Some(hash),
            Err(err) if err.kind() == io::ErrorKind::NotFound => None,
            Err(_) => return Err(ImportError::ReadSource),
        };
    }
    Ok(hashes[0].map(|_| hashes))
}

fn fingerprint(path: &Path) -> io::Result<[u8; 32]> {
    if !fs::metadata(path)?.is_file() {
        return Err(io::Error::from(io::ErrorKind::InvalidInput));
    }
    let mut file = File::open(path)?;
    let mut digest = Sha256::new();
    let mut buffer = [0; 16 * 1024];
    loop {
        let size = file.read(&mut buffer)?;
        if size == 0 {
            return Ok(digest.finalize().into());
        }
        digest.update(&buffer[..size]);
    }
}

fn copy_files(dir: &Path, copy: &Path, manifest: &Manifest) -> Result<(), ImportError> {
    for (name, hash) in FILES.into_iter().zip(manifest) {
        if hash.is_some() {
            let mut source = File::open(dir.join(name)).map_err(|_| ImportError::ReadSource)?;
            let mut target = File::create(copy.join(name)).map_err(|_| ImportError::CopyFailed)?;
            io::copy(&mut source, &mut target).map_err(|_| ImportError::CopyFailed)?;
        }
    }
    Ok(())
}
