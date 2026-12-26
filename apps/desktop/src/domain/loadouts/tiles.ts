// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Marker, PanelRead, TileRect } from "@/lib/backend/enhancement"
import type { Focus } from "./enhancement"

type Observation = {
  panel: PanelRead
  character: string
  index?: number
  at: number
}

export type Guidance = {
  checked: number
  position?: number
  stable: boolean
  confirmed: boolean
  marker?: Marker
}

function sameRect(rect: TileRect, other: TileRect, tolerance: number) {
  return rect.every((value, j) => Math.abs(value - (other[j] ?? 0)) <= tolerance)
}

function sameLayout(a: PanelRead, b: PanelRead) {
  return (
    a.slot === b.slot &&
    a.size[0] === b.size[0] &&
    a.size[1] === b.size[1] &&
    a.grid.length === b.grid.length &&
    a.grid.every((rect, i) => {
      const other = b.grid[i]
      // The selection border expands slightly when the selection moves.
      const tolerance = (a.active === i) !== (b.active === i) ? rect[2] / 9 : 0.003
      return other && sameRect(rect, other, tolerance)
    })
  )
}

function sameDetails(previous: Observation, next: Observation) {
  const { panel: a } = previous
  const { panel: b } = next
  // Two complete matches of the same piece include every active line.
  // The game may display the inactive fourth line only on some frames.
  return (
    previous.index !== undefined &&
    previous.index === next.index &&
    a.main === b.main &&
    a.set === b.set &&
    (a.stats.length === 3 || b.stats.length === 3
      ? a.stats.filter(i => b.stats.includes(i)).length === 3
      : a.stats.length === b.stats.length && b.stats.every(i => a.stats.includes(i)))
  )
}

// The right panel identifies a piece even if a border blinks or another
// tile drops out of the grid. A visible move still invalidates the old text.
function sameTile(a: PanelRead, b: PanelRead) {
  if (a.active === null || b.active === null) return false
  const first = a.grid[a.active]
  const second = b.grid[b.active]
  return !!first && !!second && sameRect(first, second, first[2] / 9)
}

// Preview a unique partial read only while the same tile stays selected.
// Never combine stats from different frames to manufacture a verified match.
export function selectionReader() {
  let previous: (Observation & { possible?: number }) | undefined
  let verified = false
  return (panel: PanelRead | null, character: string | undefined, focus: Focus, at: number) => {
    const old = previous
    // A missed row on a stationary selection shouldn't flash a warning.
    // Only complete reads refresh the deadline. A held display supplies no
    // new evidence for the outline, tile order or an automated check.
    if (
      verified &&
      old &&
      panel?.list &&
      old.panel.list &&
      panel.active !== null &&
      panel.active === old.panel.active &&
      sameLayout(old.panel, panel) &&
      character === old.character &&
      at >= old.at &&
      at - old.at <= 1600 &&
      focus.index === undefined &&
      focus.possible === old.index &&
      !focus.ambiguous &&
      (panel.set === null || panel.set === old.panel.set) &&
      (panel.main === null || panel.main === old.panel.main) &&
      panel.stats.length >= 2 &&
      panel.stats.every(i => old.panel.stats.includes(i))
    )
      return "held"
    verified = false
    previous = undefined
    const index = focus.index ?? focus.possible
    if (!panel || !character || index === undefined || focus.ambiguous) return
    // The detail screen can identify a piece without a tile. Only complete
    // reads qualify there, and never carry that evidence into a list.
    if (!panel.list && (panel.view !== "artifact" || focus.index === undefined)) return
    if (focus.index === undefined && (panel.active === null || !panel.grid[panel.active])) return
    const next = { panel, character, index: focus.index, possible: focus.possible, at }
    previous = next
    if (
      !old ||
      old.character !== character ||
      old.panel.list !== panel.list ||
      (old.index ?? old.possible) !== index ||
      at < old.at ||
      at - old.at > 3000 ||
      old.panel.slot !== panel.slot ||
      old.panel.size[0] !== panel.size[0] ||
      old.panel.size[1] !== panel.size[1]
    )
      return
    const stationary = sameTile(old.panel, panel)
    if (old.panel.active !== null && panel.active !== null && !stationary) return
    if (focus.index !== undefined && sameDetails(old, next)) {
      verified = true
      return "verified"
    }
    if (panel.list && stationary) return "preview"
  }
}

// One instance belongs to a single inventory and recommendation. Positions
// are indices in the visible grid, never the order of the synced inventory.
export function tileOrder() {
  let previous: Observation | undefined
  const positions = new Map<number, number>()
  let outline: { position: number; rect: TileRect } | undefined

  function clear() {
    positions.clear()
    outline = undefined
    previous = undefined
  }

  function observe(
    panel: PanelRead,
    character: string,
    focus: Focus,
    target: number | undefined,
    at: number,
    verified = false,
  ): Guidance {
    const { active } = panel
    const { index } = focus
    const empty = { checked: 0, stable: false, confirmed: false }
    if (
      !character ||
      !panel.list ||
      panel.slot === null ||
      active === null ||
      !panel.grid[active] ||
      (panel.view !== "artifact" && panel.view !== "character")
    ) {
      clear()
      return empty
    }
    if (
      previous &&
      (character !== previous.character ||
        at < previous.at ||
        at - previous.at > 3000 ||
        !sameLayout(previous.panel, panel))
    )
      clear()
    const next = { panel, character, index, at }
    // Native passes already performed two reads on each stationary selection.
    const stable =
      verified || (!!previous && previous.panel.active === active && sameDetails(previous, next))
    previous = next
    if (
      !stable ||
      index === undefined ||
      focus.ambiguous ||
      panel.set === null ||
      panel.main === null ||
      panel.stats.length < 3 ||
      panel.stats.length > 4
    ) {
      return { ...empty, checked: positions.size }
    }
    // Scrolling can move the selected piece. Sorting or filtering can put
    // a different piece in a known position without changing the layout.
    if (
      (positions.has(active) && positions.get(active) !== index) ||
      (!positions.has(active) && [...positions.values()].includes(index))
    ) {
      positions.clear()
      outline = undefined
    }
    positions.set(active, index)
    const position = [...positions].find(([, piece]) => piece === target)?.[0]
    const measured = position === undefined ? undefined : panel.grid[position]
    // Keep the outline still while the game's pulsing border shifts by a few pixels.
    if (position === undefined || !measured) outline = undefined
    else if (outline?.position !== position || !sameRect(outline.rect, measured, 0.003))
      outline = { position, rect: measured }
    return {
      stable: true,
      checked: positions.size,
      position,
      confirmed: position === active,
      marker: outline ? { rects: [outline.rect], expires: at + 1800 } : undefined,
    }
  }
  return { observe, clear, checked: () => positions.size }
}
