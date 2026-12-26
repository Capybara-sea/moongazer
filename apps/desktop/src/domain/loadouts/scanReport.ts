// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { SlotKey } from "@/domain/good"
import type { ListPreview, Marker, PanelRead, TileRect } from "@/lib/backend/enhancement"
import type { candidateCounts, Focus } from "./enhancement"

export type CandidateCounts = ReturnType<typeof candidateCounts>

export type ScanReport = {
  at: number
  live: boolean
  view: PanelRead["view"]
  size: [number, number]
  list: boolean
  slot?: SlotKey
  character?: string
  targetSets?: string[]
  source: "pinned" | "detected" | "carried" | "unknown"
  mismatch: boolean
  readSet: boolean
  readMain: boolean
  statCount: number
  selection?: number
  selectionRead: boolean
  previewScore: boolean
  tiles: number
  checked: number
  position?: number
  ambiguous: boolean
  outlines: number
  confirmed: boolean
  candidates?: CandidateCounts
}

export type ListShot = {
  report: ScanReport
  image: ListPreview
  rects: TileRect[]
  path?: string
}

type Input = {
  at: number
  live: boolean
  panel: PanelRead
  focus: Focus
  selectionRead: boolean
  previewScore: boolean
  pinned: string
  targetSets?: string[]
  checked: number
  position?: number
  ambiguous: boolean
  candidates?: CandidateCounts
  marker?: Marker
  confirmed: boolean
}

// Keep counts and recognition states only. A subsequent read without game
// focus must not overwrite the last result while the player inspects it.
export function scanReport(input: Input): ScanReport {
  const { panel, focus, pinned } = input
  return {
    at: input.at,
    live: input.live,
    view: panel.view,
    size: panel.size,
    list: panel.list,
    slot: focus.slot,
    character: pinned || focus.character,
    targetSets: input.targetSets,
    source: pinned
      ? "pinned"
      : focus.carried
        ? "carried"
        : focus.character
          ? "detected"
          : "unknown",
    mismatch: !!pinned && !focus.carried && !!focus.character && focus.character !== pinned,
    readSet: panel.set !== null,
    readMain: panel.main !== null,
    statCount: panel.upgrade?.rolls.length ?? panel.stats.length,
    selection: panel.active === null ? undefined : panel.active + 1,
    selectionRead: input.selectionRead,
    previewScore: input.previewScore,
    tiles: panel.grid.length,
    checked: input.checked,
    position: input.position === undefined ? undefined : input.position + 1,
    ambiguous: input.ambiguous,
    outlines: input.marker?.rects.length ?? 0,
    confirmed: input.confirmed && !!input.marker,
    candidates: input.candidates,
  }
}

export function previewRect(rect: TileRect, preview: ListPreview): TileRect {
  const [left, top, width, height] = preview.bounds
  return [
    ((rect[0] - left) * preview.width) / width,
    ((rect[1] - top) * preview.height) / height,
    (rect[2] * preview.width) / width,
    (rect[3] * preview.height) / height,
  ]
}

// The summary remains visible after leaving the game. Only a recent live
// reading of this slot can scope an enhancement notification.
export function enhancementCharacter(report: ScanReport | undefined, slot: SlotKey, at: number) {
  if (
    report?.live &&
    !report.mismatch &&
    (report.view === "artifact" || report.view === "character" || report.view === "enhancement") &&
    report.slot === slot &&
    Math.abs(report.at - at) <= 3000
  )
    return report.character
}
