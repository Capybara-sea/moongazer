// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { call, isRecord, isStrings, protocolError } from "./shared"

export type TileRect = [number, number, number, number]
export type Marker = { rects: TileRect[]; expires: number }
export type FarmingDisplay = { slots: string[]; total: string }
export type SalvageGroup = {
  name: string
  total: number
  discard: number
  onSet: number
  loose: number
}
export type OverlayGame = "genshin" | "hsr" | "zzz"
export type ArtifactPopup = {
  kind: "test" | "update" | "potential"
  title: string
  summary: string
  detail: string
  expires: number
}

export type EquippedSlot = {
  name: string
  icon?: string
  rarity: number
  level: string
  score: string
  gain: string
  active: boolean
  highest: boolean
}

export type OverlayScores = {
  current: string
  expected: string
  chance: string
  gain: string
  reference: string
}

export type OverlaySelection = OverlayScores & {
  name: string
  status: string
  preview: boolean
  highest: boolean
}

export type OverlayCard = OverlayScores & {
  target?: OverlayGame
  tracking?: string[]
  synced?: boolean
  salvage?: { set?: SalvageGroup; slot?: SalvageGroup }
  popup?: ArtifactPopup
  popupOnly?: boolean
  discAdvice?: string[]
  rosterFarming?: string
  marker?: Marker
  farming?: FarmingDisplay
  equipped?: EquippedSlot[]
  selection?: OverlaySelection
  live: boolean
  matched: boolean
  title: string
  scope: string
  headline: string
  main: string
  stats: string[]
  note: string
}

export function tile(rect: unknown): rect is TileRect {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return false
  const [x, y, width, height] = rect
  return x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= 0.45 && y + height <= 0.92
}

function equippedSlot(raw: unknown): EquippedSlot {
  if (
    !isRecord(raw) ||
    typeof raw.name !== "string" ||
    (raw.icon != null && typeof raw.icon !== "string") ||
    typeof raw.rarity !== "number" ||
    !Number.isInteger(raw.rarity) ||
    raw.rarity < 0 ||
    raw.rarity > 5 ||
    typeof raw.level !== "string" ||
    typeof raw.score !== "string" ||
    typeof raw.gain !== "string" ||
    typeof raw.active !== "boolean" ||
    typeof raw.highest !== "boolean"
  )
    throw protocolError("equipped artifact")
  return {
    name: raw.name,
    icon: raw.icon ?? undefined,
    rarity: raw.rarity,
    level: raw.level,
    score: raw.score,
    gain: raw.gain,
    active: raw.active,
    highest: raw.highest,
  }
}

function salvageGroup(raw: unknown): SalvageGroup | undefined {
  if (raw == null) return
  const count = (n: unknown): n is number =>
    typeof n === "number" && Number.isSafeInteger(n) && n >= 0
  if (
    !isRecord(raw) ||
    typeof raw.name !== "string" ||
    !count(raw.total) ||
    !count(raw.discard) ||
    !count(raw.onSet) ||
    !count(raw.loose) ||
    raw.discard + raw.onSet + raw.loose > raw.total
  )
    throw protocolError("salvage counts")
  return {
    name: raw.name,
    total: raw.total,
    discard: raw.discard,
    onSet: raw.onSet,
    loose: raw.loose,
  }
}

function scores(raw: Record<string, unknown>): OverlayScores {
  const { current, expected, chance, gain, reference } = raw
  if (
    typeof current !== "string" ||
    typeof expected !== "string" ||
    typeof chance !== "string" ||
    typeof gain !== "string" ||
    typeof reference !== "string"
  )
    throw protocolError("artifact scores")
  return { current, expected, chance, gain, reference }
}

export async function enhancementFrame(waitForChange = false): Promise<OverlayCard | null> {
  const frame = await call("enhancement_frame", { waitForChange })
  if (frame === null) return null
  if (
    isRecord(frame) &&
    typeof frame.live === "boolean" &&
    typeof frame.matched === "boolean" &&
    typeof frame.title === "string" &&
    typeof frame.scope === "string" &&
    typeof frame.headline === "string" &&
    typeof frame.main === "string" &&
    isStrings(frame.stats) &&
    typeof frame.note === "string"
  ) {
    const target = frame.game ?? frame.target
    if (
      frame.popupOnly !== undefined &&
      (typeof frame.popupOnly !== "boolean" ||
        (frame.popupOnly && ((target && target !== "genshin") || !frame.popup)))
    )
      throw protocolError("standalone notification")
    const tracking = frame.tracking
    if (
      tracking != null &&
      ((target !== undefined && target !== "genshin") ||
        !isStrings(tracking) ||
        tracking.length !== frame.stats.length ||
        tracking.length > 4)
    )
      throw protocolError("enhancement changes")
    const discAdvice = frame.discAdvice
    if (
      discAdvice != null &&
      (target !== "zzz" || !isStrings(discAdvice) || discAdvice.length !== 2)
    )
      throw protocolError("drive disc advice")
    const rosterFarming = frame.rosterFarming
    if (rosterFarming != null && (target !== "zzz" || typeof rosterFarming !== "string"))
      throw protocolError("roster farming")
    if (target !== undefined && target !== "genshin" && target !== "hsr" && target !== "zzz")
      throw protocolError("overlay game")
    let popup: ArtifactPopup | undefined
    if (frame.popup != null) {
      const raw = frame.popup
      if (
        (target && target !== "genshin") ||
        !isRecord(raw) ||
        (raw.kind !== "test" && raw.kind !== "update" && raw.kind !== "potential") ||
        typeof raw.title !== "string" ||
        typeof raw.summary !== "string" ||
        typeof raw.detail !== "string" ||
        typeof raw.expires !== "number" ||
        !Number.isSafeInteger(raw.expires)
      )
        throw protocolError("artifact notification")
      if (raw.expires > Date.now() && (frame.live || raw.kind === "test")) {
        popup = {
          kind: raw.kind,
          title: raw.title,
          summary: raw.summary,
          detail: raw.detail,
          expires: raw.expires,
        }
      }
    }
    let salvage: OverlayCard["salvage"]
    if (frame.salvage != null) {
      if (
        !isRecord(frame.salvage) ||
        Array.isArray(frame.salvage) ||
        tracking ||
        (target && target !== "genshin")
      )
        throw protocolError("salvage display")
      salvage = { set: salvageGroup(frame.salvage.set), slot: salvageGroup(frame.salvage.slot) }
    }
    let equipped: EquippedSlot[] | undefined
    if (frame.equipped != null) {
      if (!Array.isArray(frame.equipped) || frame.equipped.length !== 5)
        throw protocolError("equipped slots")
      equipped = frame.equipped.map(equippedSlot)
    }
    let selection: OverlaySelection | undefined
    if (frame.selection != null) {
      const raw = frame.selection
      if (
        !isRecord(raw) ||
        typeof raw.name !== "string" ||
        typeof raw.status !== "string" ||
        typeof raw.preview !== "boolean" ||
        typeof raw.highest !== "boolean"
      )
        throw protocolError("selected artifact")
      selection = {
        name: raw.name,
        status: raw.status,
        preview: raw.preview,
        highest: raw.highest,
        ...scores(raw),
      }
    }
    let farming: FarmingDisplay | undefined
    if (frame.farming != null) {
      const raw = frame.farming
      if (
        !isRecord(raw) ||
        !isStrings(raw.slots) ||
        raw.slots.length !== 5 ||
        typeof raw.total !== "string"
      )
        throw protocolError("artifact farming times")
      farming = { slots: raw.slots, total: raw.total }
    }
    let marker: Marker | undefined
    if (frame.marker != null) {
      const raw = frame.marker
      if (
        !isRecord(raw) ||
        !Array.isArray(raw.rects) ||
        !raw.rects.length ||
        !raw.rects.every(tile) ||
        (frame.matched && raw.rects.length !== 1) ||
        typeof raw.expires !== "number" ||
        !Number.isSafeInteger(raw.expires)
      ) {
        throw protocolError("artifact marker")
      }
      if (raw.expires > Date.now()) marker = { rects: raw.rects, expires: raw.expires }
    }
    return {
      target: target ?? "genshin",
      tracking: tracking ?? undefined,
      synced: !!tracking && frame.synced === true,
      salvage,
      popup,
      popupOnly: frame.popupOnly === true,
      discAdvice: discAdvice ?? undefined,
      rosterFarming: rosterFarming ?? undefined,
      marker,
      farming,
      equipped,
      selection: frame.marker && !marker ? undefined : selection,
      live: frame.live,
      matched: frame.matched && (target === "zzz" || !!marker),
      title: frame.title,
      scope: frame.scope,
      headline: frame.headline,
      main: frame.main,
      stats: frame.stats,
      ...scores(frame),
      note: frame.matched && !marker && target !== "zzz" ? "" : frame.note,
    }
  }
  throw protocolError("enhancement frame")
}
