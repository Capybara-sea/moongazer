// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { listen } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { lang } from "@/i18n"
import type { ScreenTarget } from "./artifactScreen"
import { type OverlayCard, type TileRect, tile } from "./enhancementFrame"
import { call, isRecord, protocolError } from "./shared"

export type {
  ArtifactPopup,
  EquippedSlot,
  FarmingDisplay,
  Marker,
  OverlayCard,
  OverlayGame,
  OverlayScores,
  OverlaySelection,
  SalvageGroup,
  TileRect,
} from "./enhancementFrame"
export { enhancementFrame } from "./enhancementFrame"

export type Combination = { main: number; set: number; stats: number[]; pending?: number }
export type ListPreview = {
  bounds: TileRect
  width: number
  height: number
  pixels: Uint8ClampedArray<ArrayBuffer>
}
export type Vocabulary = {
  characters: string[]
  slots: string[]
  sets: string[]
  pieces?: string[][]
  mains: [string, boolean, number[]][]
  stats: [string, string][]
  rolls?: [string, boolean][]
}

export type UpgradeRead = {
  level: number | null
  mainValue: number | null
  rolls: [number, number][]
}

export type PanelRead = {
  view: "character" | "artifact" | "enhancement" | "salvage" | "inventory" | "unknown"
  upgrade?: UpgradeRead
  character: number | null
  slot: number | null
  set: number | null
  main: number | null
  stats: number[]
  size: [number, number]
  preview?: ListPreview
  grid: TileRect[]
  active: number | null
  list: boolean
}

function validIndex(value: unknown, length: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length
}

function listPreview(raw: unknown, full?: [number, number]): ListPreview {
  const stride = full ? Math.ceil(Math.max(full[0] / 3840, full[1] / 2160)) : 1
  if (
    isRecord(raw) &&
    (full
      ? Array.isArray(raw.bounds) &&
        raw.bounds.length === 4 &&
        raw.bounds.every((n, i) => n === (i < 2 ? 0 : 1)) &&
        raw.width === Math.ceil(full[0] / stride) &&
        raw.height === Math.ceil(full[1] / stride)
      : tile(raw.bounds) && raw.bounds[1] >= 0.08) &&
    validIndex(raw.width, full ? 3841 : 1101) &&
    validIndex(raw.height, full ? 2161 : 1101) &&
    raw.width > 0 &&
    raw.height > 0 &&
    typeof raw.rgba === "string" &&
    raw.rgba.length === 4 * Math.ceil((raw.width * raw.height * 4) / 3)
  ) {
    try {
      const bytes = atob(raw.rgba)
      if (bytes.length === raw.width * raw.height * 4) {
        const pixels = new Uint8ClampedArray(bytes.length)
        for (let i = 0; i < bytes.length; i++) pixels[i] = bytes.charCodeAt(i)
        return {
          bounds: tile(raw.bounds) ? raw.bounds : [0, 0, 1, 1],
          width: raw.width,
          height: raw.height,
          pixels,
        }
      }
    } catch {
      // Report malformed base64 like other invalid IPC responses.
    }
  }
  throw protocolError("artifact preview")
}

export async function readEnhancementPanel(
  words: Vocabulary,
  preview = false,
  delayMs = 0,
  fullFrame = false,
  standby = false,
): Promise<PanelRead | null> {
  const reply = await call("read_enhancement_panel", {
    words,
    english: lang === "en",
    preview,
    ...(fullFrame && { fullFrame }),
    ...(standby && !preview && { standby }),
    delayMs,
  })
  return reply === null ? null : parsePanel(reply, words, preview, fullFrame)
}

function upgradeRead(raw: unknown, words: Vocabulary): UpgradeRead {
  if (
    !isRecord(raw) ||
    !(raw.level === null || validIndex(raw.level, 21)) ||
    !(
      raw.mainValue === null ||
      (typeof raw.mainValue === "number" && raw.mainValue > 0 && raw.mainValue <= 5000)
    ) ||
    !Array.isArray(raw.rolls) ||
    raw.rolls.length > 4
  )
    throw protocolError("enhancement stats")
  const rolls: [number, number][] = []
  for (const pair of raw.rolls) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !validIndex(pair[0], words.rolls?.length ?? 0) ||
      typeof pair[1] !== "number" ||
      !Number.isFinite(pair[1]) ||
      pair[1] <= 0 ||
      pair[1] > 5000
    )
      throw protocolError("enhancement roll")
    rolls.push([pair[0], pair[1]])
  }
  return { level: raw.level, mainValue: raw.mainValue, rolls }
}

function parsePanel(
  reply: unknown,
  words: Vocabulary,
  preview = false,
  fullFrame = false,
): PanelRead {
  if (
    isRecord(reply) &&
    (reply.view === "character" ||
      reply.view === "artifact" ||
      reply.view === "enhancement" ||
      reply.view === "salvage" ||
      reply.view === "inventory" ||
      reply.view === "unknown") &&
    (reply.character === null || validIndex(reply.character, words.characters.length)) &&
    (reply.view !== "salvage" ||
      (!reply.list &&
        reply.character === null &&
        Array.isArray(reply.grid) &&
        !reply.grid.length)) &&
    (reply.slot === null || validIndex(reply.slot, words.slots.length)) &&
    (reply.set === null || validIndex(reply.set, words.sets.length)) &&
    (reply.main === null || validIndex(reply.main, words.mains.length)) &&
    Array.isArray(reply.stats) &&
    reply.stats.every(n => validIndex(n, words.stats.length)) &&
    new Set(reply.stats).size === reply.stats.length &&
    Array.isArray(reply.grid) &&
    reply.grid.every(tile) &&
    (reply.active === null || validIndex(reply.active, reply.grid.length)) &&
    Array.isArray(reply.size) &&
    reply.size.length === 2 &&
    validIndex(reply.size[0], 7681) &&
    reply.size[0] >= 800 &&
    validIndex(reply.size[1], 4321) &&
    reply.size[1] >= 450 &&
    (reply.view === "enhancement"
      ? !reply.list &&
        !reply.grid.length &&
        !reply.stats.length &&
        (reply.set === null ||
          (reply.slot !== null && !!words.pieces?.[reply.slot]?.[reply.set])) &&
        reply.character === null
      : reply.upgrade === undefined) &&
    (reply.preview === undefined ||
      (preview &&
        (fullFrame ||
          ((reply.list === true || (reply.view === "artifact" && reply.grid.length >= 2)) &&
            (reply.view === "artifact" || reply.view === "character"))))) &&
    typeof reply.list === "boolean"
  ) {
    return {
      view: reply.view,
      upgrade: reply.view === "enhancement" ? upgradeRead(reply.upgrade, words) : undefined,
      character: reply.character,
      slot: reply.slot,
      set: reply.set,
      main: reply.main,
      stats: reply.stats,
      grid: reply.grid,
      size: [reply.size[0], reply.size[1]],
      preview:
        reply.preview === undefined
          ? undefined
          : listPreview(reply.preview, fullFrame ? [reply.size[0], reply.size[1]] : undefined),
      active: reply.active,
      list: reply.list,
    }
  }
  throw protocolError("enhancement panel")
}

export async function checkArtifactTiles(request: {
  words: Vocabulary
  candidates: Combination[]
  target: ScreenTarget
  loginAt: number
  expires: number
}) {
  const result = await call("check_artifact_tiles", {
    request: { ...request, english: lang === "en" },
  })
  if (
    isRecord(result) &&
    typeof result.found === "boolean" &&
    Array.isArray(result.panels) &&
    result.panels.length > 0 &&
    result.panels.length <= 24
  ) {
    const panels = result.panels.map(p => parsePanel(p, request.words))
    if (
      panels.every(
        p =>
          p.list &&
          p.active !== null &&
          p.slot !== null &&
          p.main !== null &&
          p.set !== null &&
          p.stats.length >= 3 &&
          p.stats.length <= 4,
      ) &&
      new Set(panels.map(p => p.active)).size === panels.length
    )
      return { found: result.found, panels }
  }
  throw protocolError("artifact tile check")
}

export async function setEnhancementOverlay(card: OverlayCard | null) {
  await call("set_enhancement_overlay", { card })
}

export function isArtifactPngButton() {
  return getCurrentWindow().label === "enhancement-save"
}

export async function requestArtifactPng() {
  await call("request_artifact_png")
}

export function onArtifactPngRequest(handler: () => void) {
  return listen("artifact-png-requested", handler)
}

export async function saveArtifactPng(png: string) {
  const path = await call("save_artifact_png", { png })
  if (typeof path === "string" && path.length > 0) return path
  throw protocolError("artifact screenshot")
}
