// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import type { Text } from "@/i18n"

const errors: Record<string, string> = {
  missingDatabase: "The selected folder does not contain Userdata.db.",
  readSource: "Could not read the source database. Check folder permissions and try again.",
  copyFailed:
    "Could not copy the database. Check temporary folder permissions and free disk space.",
  invalidDatabase: "Could not open the database or verify its integrity.",
  unsupportedDatabase: "This database has no Snap Hutao tables supported by this import.",
  sourceChanged: "The database changed while it was being read. Close Snap Hutao and try again.",
  previewExpired: "The preview has expired. Choose the source again.",
  invalidSelection: "This selection is no longer available. Preview the source again.",
  projectUidRequired: "Choose a valid Genshin Impact UID for each selected upgrade project.",
  projectGoalConflict:
    "The destination UID already has a different target for a goal being moved. Adjust that account’s plan or choose another UID, then retry.",
  storage: "Could not save the import. You can retry from this preview.",
}

export const hutao: Text["hutao"] = {
  title: "Import data from Snap Hutao",
  hint: "Import wish records, upgrade projects, and past challenges.",
  start: "Import data",
  sourceTitle: "Choose a Snap Hutao data source",
  noSource:
    "No usable Snap Hutao database was found in Documents. Choose the folder that contains Userdata.db.",
  pick: "Choose folder",
  missing: "Userdata.db is missing",
  preview: "Choose what to import",
  empty: "This database has no records to import.",
  confirm: "Import selection",
  projectAccount: "Upgrade project account",
  chooseProjectUid: "Choose a UID",
  enterProjectUid: "Enter UID manually",
  uidFormat: "Enter a 9- or 10-digit Genshin Impact UID.",
  changeProjectUid: "Confirming moves this project's imported goals to the new account.",
  result: "Import results",
  back: "Back to sources",
  cancel: "Cancel",
  close: "Close",
  loading: "Reading…",
  saving: "Importing…",
  failed: "Could not complete this operation. Try again.",
  errors,
  kinds: {
    wishes: "Wish records",
    cultivation: "Upgrade projects",
    abyss: "Spiral Abyss",
    theater: "Imaginarium Theater",
    stygian: "Stygian Onslaught",
  },
  records: n => `${n} ${n === "1" ? "record" : "records"}`,
  goals: n => `${n} ${n === "1" ? "planner goal" : "planner goals"}`,
  unavailable: kind => `Some or all tables for ${kind} could not be read.`,
  skipped: n => `${n} unreadable or unsupported ${n === "1" ? "record" : "records"} skipped`,
  unknownItems: n => `${n} wish ${n === "1" ? "record has" : "records have"} an unknown rarity`,
  resultLine: (added, known, skipped) =>
    `${added} added · ${known} already present · ${skipped} skipped`,
  viewWishes: "View wishes",
  viewPlanner: "View planner",
  plannerAccount: "Planner account",
  plannerOffline:
    "This account has no detailed game snapshot. Sync it to calculate material needs from its current levels and inventory.",
  challengeHistory: "Challenge history",
  noChallenges: "This account has no past records for this challenge.",
  season: n => `Season ${n}`,
  unnamed: "Unnamed archive",
  yes: "Yes",
  no: "No",
  wishAccount: "Wish account",
  followAccount: "Follow current account",
  unknownRank: "Unknown rarity",
  rankWarning:
    "Some wishes have an unknown item rarity. Pity statistics and predictions may be affected.",
  cloud: {
    start: "Restore from Hutao Passport",
    title: "Restore wish history from Hutao Passport",
    email: "Hutao Passport email",
    password: "Password",
    login: "Sign in and view backups",
    loggingIn: "Signing in and checking for backups…",
    choose: "Select the Genshin Impact UIDs to restore",
    empty: "This Hutao Passport account has no wish backups to restore.",
    switchAccount: "Switch account",
    restore: "Restore selected backups",
    restoring: "Downloading and restoring wish history…",
    result: "Wish restore results",
    resultLine: (added, known) => `${added} added · ${known} already present`,
    errors: {
      invalidCredentials: "The email address or password is incorrect.",
      sessionExpired: "The Hutao Passport session expired. Sign in again.",
      serviceUnavailable: "The Hutao backup service is unavailable. Try again later.",
      invalidSelection: "Some selected backups are unavailable. Sign in again to refresh the list.",
      invalidBackup: "Could not read the wish backup. Try again later.",
      backupTooLarge:
        "The backup data exceeds the restore size limit. Try selecting fewer accounts.",
      storage: "Could not save the wish records. Try again.",
    },
  },
}
