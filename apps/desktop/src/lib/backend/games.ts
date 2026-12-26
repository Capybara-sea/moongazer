// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  call,
  isNullableNumber,
  isNullableString,
  isNumber,
  isOneOf,
  isRecord,
  protocolError,
} from "./shared"
import { parseWishExport } from "./wishes"

export type Game = "hsr" | "zzz"
export type GameCharacter = {
  key: string
  level: number
  rank: number | null
  ascension: number | null
  skills: Record<string, number>
}
export type GameWeapon = {
  key: string
  level: number
  rank: number | null
  ascension: number | null
  owner: string | null
  ownerUnknown: boolean
  locked: boolean
}
export type GameGear = {
  set: string
  slot: string
  level: number
  rarity: string
  main: string
  mainValue: number | null
  stats: { key: string; value: number }[]
  owner: string | null
  ownerUnknown: boolean
  locked: boolean
}
export type GamePull = {
  id: string
  banner: string
  item: string
  rank: number | null
  time: number
}
export type GameProfile = {
  uid: number
  inventory: {
    characters: GameCharacter[]
    weapons: GameWeapon[]
    gear: GameGear[]
    jade: number | null
    shards: number | null
    materialTypes: number | null
    fullDiscs: boolean
    team: { key: string; stats: Record<string, number> }[]
  }
  pulls: GamePull[]
  inventoryAt: number | null
  pullsAt: number | null
}
type Preview = {
  screen: boolean
  below15: number
  uid: number | null
  characters: number
  weapons: number
  gear: number
  pulls: number
  fullDiscs: boolean
}
export type PickedGameFile = { ticket: number; series: boolean; accounts: Preview[] }

function isItem(row: unknown): row is Record<string, unknown> {
  return (
    isRecord(row) &&
    typeof row.key === "string" &&
    isNumber(row.level) &&
    isNullableNumber(row.rank)
  )
}

function isGear(row: unknown) {
  return (
    isRecord(row) &&
    typeof row.set === "string" &&
    typeof row.slot === "string" &&
    typeof row.rarity === "string" &&
    isNumber(row.level) &&
    typeof row.main === "string" &&
    isNullableNumber(row.mainValue) &&
    isNullableString(row.owner) &&
    typeof row.ownerUnknown === "boolean" &&
    typeof row.locked === "boolean" &&
    Array.isArray(row.stats) &&
    row.stats.every(s => isRecord(s) && typeof s.key === "string" && isNumber(s.value))
  )
}

function isProfile(p: unknown): p is GameProfile {
  if (!isRecord(p) || !isRecord(p.inventory)) return false
  const { characters, weapons, gear, jade } = p.inventory
  return (
    isNumber(p.uid) &&
    isNullableNumber(p.inventoryAt) &&
    isNullableNumber(p.pullsAt) &&
    Array.isArray(characters) &&
    characters.every(
      c =>
        isItem(c) &&
        isNullableNumber(c.ascension) &&
        isRecord(c.skills) &&
        Object.values(c.skills).every(isNumber),
    ) &&
    Array.isArray(weapons) &&
    weapons.every(
      w =>
        isItem(w) &&
        isNullableNumber(w.ascension) &&
        isNullableString(w.owner) &&
        typeof w.ownerUnknown === "boolean" &&
        typeof w.locked === "boolean",
    ) &&
    Array.isArray(gear) &&
    gear.every(isGear) &&
    isNullableNumber(jade) &&
    isNullableNumber(p.inventory.shards) &&
    isNullableNumber(p.inventory.materialTypes) &&
    typeof p.inventory.fullDiscs === "boolean" &&
    Array.isArray(p.inventory.team) &&
    p.inventory.team.every(
      m =>
        isRecord(m) &&
        typeof m.key === "string" &&
        isRecord(m.stats) &&
        Object.values(m.stats).every(isNumber),
    ) &&
    Array.isArray(p.pulls) &&
    p.pulls.every(
      w =>
        isRecord(w) &&
        typeof w.id === "string" &&
        typeof w.banner === "string" &&
        typeof w.item === "string" &&
        isNumber(w.time) &&
        isNullableNumber(w.rank),
    )
  )
}

export async function gameProfiles(game: Game): Promise<GameProfile[]> {
  const rows = await call("game_profiles", { game })
  if (!Array.isArray(rows) || !rows.every(isProfile)) throw protocolError("game profiles")
  return rows
}

export async function pickGameFile(game: Game): Promise<PickedGameFile | null> {
  return parseGameFile(await call("pick_game_file", { game }))
}

export function parseGameFile(file: unknown): PickedGameFile | null {
  if (file === null) return null
  if (
    !isRecord(file) ||
    !isNumber(file.ticket) ||
    typeof file.series !== "boolean" ||
    !Array.isArray(file.accounts) ||
    !file.accounts.length ||
    !file.accounts.every(
      (p): p is Preview =>
        isRecord(p) &&
        isNullableNumber(p.uid) &&
        typeof p.screen === "boolean" &&
        isNumber(p.below15) &&
        isNumber(p.characters) &&
        isNumber(p.weapons) &&
        isNumber(p.gear) &&
        typeof p.fullDiscs === "boolean" &&
        isNumber(p.pulls),
    )
  )
    throw protocolError("game file")
  return { ticket: file.ticket, series: file.series, accounts: file.accounts }
}

export async function importGameFile(
  game: Game,
  ticket: number,
  index: number,
  uid: number,
  watch: boolean,
) {
  const added = await call("import_game_file", { game, ticket, index, uid, watch })
  if (!isNumber(added)) throw protocolError("game import")
  return added
}

export async function deleteGameProfile(game: Game, uid: number) {
  await call("delete_game_profile", { game, uid })
}

export async function exportGameHistory(game: Game, uid: number, fileName: string) {
  return parseWishExport(await call("export_game_history", { game, uid, fileName }))
}

const PHASES = [
  "off",
  "watching",
  "updated",
  "read",
  "invalidFile",
  "wrongAccount",
  "storage",
] as const
export type GameSyncStatus = {
  running: boolean | null
  phase: (typeof PHASES)[number]
  revision: number
  uid: number | null
}
export async function gameSyncStatus(game: Game): Promise<GameSyncStatus> {
  const s = await call("game_sync_status", { game })
  if (
    !isRecord(s) ||
    !(s.running === null || typeof s.running === "boolean") ||
    !isOneOf(PHASES, s.phase) ||
    !isNumber(s.revision) ||
    !isNullableNumber(s.uid)
  ) {
    throw protocolError("game sync status")
  }
  return { running: s.running, phase: s.phase, revision: s.revision, uid: s.uid }
}

export async function stopGameSync(game: Game) {
  await call("stop_game_sync", { game })
}
