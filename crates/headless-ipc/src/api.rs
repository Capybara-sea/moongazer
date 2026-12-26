// SPDX-License-Identifier: MIT

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const VERSION: u32 = 1;
pub const MAX_MESSAGE: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Section {
    Materials,
    Characters,
    Weapons,
    Artifacts,
}

impl Section {
    pub fn key(self) -> &'static str {
        match self {
            Self::Materials => "materials",
            Self::Characters => "characters",
            Self::Weapons => "weapons",
            Self::Artifacts => "artifacts",
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ArtifactQuery {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slot: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub character: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub main_stat: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set: Option<String>,
}

impl ArtifactQuery {
    pub fn matches(&self, artifact: &account::Artifact) -> bool {
        [
            (&self.slot, &artifact.slot_key),
            (&self.character, &artifact.location),
            (&self.main_stat, &artifact.main_stat_key),
            (&self.set, &artifact.set_key),
        ]
        .into_iter()
        .all(|(filter, value)| {
            filter
                .as_ref()
                .is_none_or(|filter| filter.eq_ignore_ascii_case(value))
        })
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureMethod {
    #[default]
    Auto,
    Pktmon,
    Compatible,
    Npcap,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "command", rename_all = "snake_case")]
pub enum Command {
    Status,
    Stop,
    SyncStart {
        uid: u64,
        timeout: u32,
        authorize: bool,
        compatible: bool,
    },
    SyncStatus {
        session: String,
    },
    SyncStop {
        session: String,
    },
    Import {
        uid: u64,
        leyline: String,
    },
    Snapshot {
        uid: u64,
        section: Section,
        max_age: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        artifact_query: Option<ArtifactQuery>,
    },
    DesktopPoll {
        after: u64,
    },
    DesktopCaptureStatus,
    DesktopCaptureChanges,
    DesktopCaptureStart {
        authorize: bool,
        remember: bool,
        wish_auto_read: bool,
    },
    DesktopCaptureStop,
    DesktopCaptureMethod {
        method: CaptureMethod,
    },
    DesktopNpcapInstalled,
    DesktopWishRefresh {
        all: bool,
    },
    DesktopWishLink {
        url: String,
    },
    DesktopWishCopyLink,
    DesktopWishCancel,
    DesktopCaptureSave,
    DesktopWishAutoRead {
        on: bool,
    },
    DesktopWishRecords {
        uid: u64,
    },
    DesktopWishDeleteArchive {
        uid: u64,
        ordinary: Vec<u64>,
        ugc: Vec<u64>,
        local_ordinary: Vec<u64>,
        local_ugc: Vec<u64>,
    },
    DesktopGrant,
    DesktopRevokeGrant,
    SnapshotDays {
        uid: u64,
        from: String,
        to: String,
    },
    SnapshotDaily {
        uid: u64,
        day: String,
        #[serde(default)]
        full: bool,
    },
    SnapshotDayState {
        uid: u64,
        day: String,
    },
    DesktopSnapshots,
    DesktopSnapshotImport {
        text: String,
        modified_at: Option<i64>,
        confirmed: bool,
    },
    /// Snapshot document as a JSON object (or null when no raw data is kept).
    SnapshotDocument {
        id: i64,
    },
    /// Legacy desktop clients expect the document as JSON text.
    DesktopSnapshotExport {
        id: i64,
    },
    DesktopSnapshotKeep {
        id: i64,
    },
    DesktopSnapshotDelete {
        id: i64,
    },
    DesktopAccountDelete {
        uid: Option<u64>,
    },
    DesktopTimeline {
        session: i64,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DeleteArchiveResult {
    Deleted,
    Changed,
    Reading,
}

#[derive(Serialize, Deserialize)]
pub struct Request {
    pub version: u32,
    pub command: Command,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Reply {
    pub version: u32,
    pub status: String,
    pub data: Value,
}

impl Reply {
    pub fn new(status: &str, data: Value) -> Self {
        Self {
            version: VERSION,
            status: status.to_owned(),
            data,
        }
    }

    pub fn code(status: &str) -> Self {
        Self::new(status, json!(null))
    }
}

pub fn valid_uid(uid: u64) -> bool {
    (10_000..=u32::MAX.into()).contains(&uid)
}
