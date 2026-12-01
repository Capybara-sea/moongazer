// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { names } from "@/domain/gameData"
import { characterCaps, isPlannable, talentPhase, weaponCaps } from "@/domain/planner"
import { ITEM_IDS, itemOf } from "@/domain/wishes"
import {
  call,
  isNullableNumber,
  isNullableString,
  isOneOf,
  isRecord,
  protocolError,
} from "./shared"

export const CHALLENGE_KINDS = ["abyss", "theater", "stygian"] as const
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number]
const IMPORT_KINDS = ["wishes", "cultivation", ...CHALLENGE_KINDS] as const
export type HutaoKind = (typeof IMPORT_KINDS)[number]

export type HutaoFolder = { path: string; name: string; hasDatabase: boolean }
export type HutaoDataset = {
  id: number
  kind: HutaoKind
  name: string | null
  uid: number | null
  records: number
  firstAt: number | null
  lastAt: number | null
}
type PreviewDataset = HutaoDataset & { skipped: number; unknownItems: number }
type Diagnostic = { kind: HutaoKind; unavailable: boolean; skipped: number }
export type HutaoPreview = {
  session: number
  source: string
  datasets: PreviewDataset[]
  diagnostics: Diagnostic[]
}
export type HutaoSelection = { id: number; projectUid: number | null }
export type HutaoResult = { id: number; uid: number; added: number; known: number; skipped: number }

const integer = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value)

function isDataset(value: unknown): value is HutaoDataset {
  return (
    isRecord(value) &&
    integer(value.id) &&
    isOneOf(IMPORT_KINDS, value.kind) &&
    isNullableString(value.name) &&
    isNullableNumber(value.uid) &&
    integer(value.records) &&
    isNullableNumber(value.firstAt) &&
    isNullableNumber(value.lastAt)
  )
}

function isPreviewDataset(value: unknown): value is PreviewDataset {
  return (
    isRecord(value) && integer(value.skipped) && integer(value.unknownItems) && isDataset(value)
  )
}

function isDiagnostic(value: unknown): value is Diagnostic {
  return (
    isRecord(value) &&
    isOneOf(IMPORT_KINDS, value.kind) &&
    typeof value.unavailable === "boolean" &&
    integer(value.skipped)
  )
}

function list<T>(value: unknown, check: (item: unknown) => item is T, what: string): T[] {
  if (Array.isArray(value) && value.every(check)) return value
  throw protocolError(what)
}

export async function scanHutao() {
  return list(
    await call("scan_hutao"),
    (value): value is HutaoFolder =>
      isRecord(value) &&
      typeof value.path === "string" &&
      typeof value.name === "string" &&
      typeof value.hasDatabase === "boolean",
    "Snap Hutao folders",
  )
}

export async function pickHutaoFolder() {
  const path = await call("pick_hutao_folder")
  if (isNullableString(path)) return path
  throw protocolError("Snap Hutao folder")
}

/** Snap Hutao stores item IDs and gets the rank and names from game data. */
function itemMetadata() {
  const characters: Record<string, { name: string; rarity: number }> = names.characters
  const weapons: Record<string, { name: string; rarity: number }> = names.weapons
  const items: Record<number, { name: string; rank: number; itemType: string }> = {}
  for (const id of ITEM_IDS) {
    const item = itemOf(id)
    if (!item) continue
    const data = item.kind === "characters" ? characters[item.key] : weapons[item.key]
    if (data) {
      items[id] = {
        name: data.name,
        rank: data.rarity,
        itemType: item.kind === "characters" ? "Character" : "Weapon",
      }
    }
  }
  return items
}

function plannerMetadata() {
  const weapons: Record<string, { rarity: number }> = names.weapons
  const items: Record<
    number,
    { key: string; kind: "character" | "weapon"; caps: readonly number[] }
  > = {}
  for (const id of ITEM_IDS) {
    const item = itemOf(id)
    if (!item) continue
    const kind = item.kind === "characters" ? "character" : "weapon"
    if (!isPlannable(kind, item.key)) continue
    items[id] = {
      key: item.key,
      kind,
      caps: kind === "character" ? characterCaps() : weaponCaps(weapons[item.key]?.rarity ?? 5),
    }
  }
  return { items, talentPhases: Array.from({ length: 10 }, (_, i) => talentPhase(i + 1)) }
}

let plannerCatalog: ReturnType<typeof plannerMetadata> | undefined
export const hutaoPlannerCatalog = () => (plannerCatalog ??= plannerMetadata())

export async function previewHutao(directory: string): Promise<HutaoPreview> {
  const value = await call("preview_hutao", {
    directory,
    items: itemMetadata(),
    planner: hutaoPlannerCatalog(),
  })
  if (!isRecord(value) || !integer(value.session) || typeof value.source !== "string") {
    throw protocolError("Snap Hutao preview")
  }
  try {
    return {
      session: value.session,
      source: value.source,
      datasets: list(value.datasets, isPreviewDataset, "Snap Hutao datasets"),
      diagnostics: list(value.diagnostics, isDiagnostic, "Snap Hutao diagnostics"),
    }
  } catch (error) {
    await cancelHutaoPreview(value.session)
    throw error
  }
}

export async function cancelHutaoPreview(session: number) {
  await call("cancel_hutao_preview", { session })
}

export async function importHutao(session: number, selections: HutaoSelection[]) {
  return list(
    await call("import_hutao", { session, selections }),
    (item): item is HutaoResult =>
      isRecord(item) &&
      integer(item.id) &&
      integer(item.uid) &&
      integer(item.added) &&
      integer(item.known) &&
      integer(item.skipped),
    "Snap Hutao import results",
  )
}

type HutaoBackupEntry = { uid: number; itemCount: number }
type HutaoRestoreResult = { uid: number; added: number; known: number; unknownItems: number }

// Keep reservations ordered even if a previous dialog closes before its IPC reply.
let pendingReservation: Promise<unknown> = Promise.resolve()

export function beginHutaoRestore(attempt: string) {
  const reservation = pendingReservation
    .catch(() => {})
    .then(() => call("begin_hutao_restore", { attempt }))
  pendingReservation = reservation
  return reservation
}

export async function loginHutaoRestore(attempt: string, email: string, password: string) {
  return list(
    await call("login_hutao_restore", { attempt, email, password }),
    (item): item is HutaoBackupEntry =>
      isRecord(item) && integer(item.uid) && integer(item.itemCount),
    "Snap Hutao cloud backups",
  )
}

export async function restoreHutaoWishes(attempt: string, uids: number[]) {
  return list(
    await call("restore_hutao_wishes", { attempt, uids, items: itemMetadata() }),
    (item): item is HutaoRestoreResult =>
      isRecord(item) &&
      integer(item.uid) &&
      integer(item.added) &&
      integer(item.known) &&
      integer(item.unknownItems),
    "Snap Hutao cloud restore results",
  )
}

export async function cancelHutaoRestore(attempt: string) {
  await call("cancel_hutao_restore", { attempt })
}

export async function getHutaoUids(which: "planner" | "challenges") {
  return list(
    await call(which === "planner" ? "hutao_planner_uids" : "challenge_history_uids"),
    integer,
    "Snap Hutao account list",
  )
}

export async function getChallengeHistory(uid: number, kind: ChallengeKind) {
  return list(
    await call("challenge_history", { uid, kind }),
    (item): item is Record<string, unknown> & { season: number } =>
      isRecord(item) && integer(item.season),
    "challenge history",
  )
}
