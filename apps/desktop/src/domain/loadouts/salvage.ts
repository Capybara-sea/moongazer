// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { SLOTS, type SlotKey } from "@/domain/good"
import type { PanelRead } from "@/lib/backend/enhancement"
import type { Focus } from "./enhancement"

export type SalvageFocus = { setKey?: string; slot?: SlotKey; index?: number }

// The page, the two grouping labels and the individual verdict have
// different evidence requirements. A held label never identifies an item.
export function salvageReader() {
  let seen: number | undefined
  let set: { key: string; at: number } | undefined
  let slot: { key: SlotKey; at: number } | undefined
  let previous: { sets: string[]; index: number; at: number } | undefined
  return (
    panel: PanelRead | null,
    sets: string[],
    match: Focus,
    now: number,
    failed = false,
  ): SalvageFocus | undefined => {
    const last = previous
    previous = undefined
    const recent = (at: number) => now >= at && now - at <= 2000
    const detected = panel?.view === "salvage"
    const uncertain =
      failed ||
      (panel &&
        !panel.list &&
        panel.character === null &&
        (panel.view === "unknown" || panel.view === "artifact"))
    if (!detected && !(uncertain && seen !== undefined && recent(seen))) {
      seen = set = slot = undefined
      return
    }
    let index: number | undefined
    if (detected) {
      seen = now
      const setKey = panel.set === null ? undefined : sets[panel.set]
      const part = panel.slot === null ? undefined : SLOTS[panel.slot]
      if ((setKey && set && set.key !== setKey) || (part && slot && slot.key !== part)) {
        set = slot = undefined
      }
      if (setKey) set = { key: setKey, at: now }
      if (part) slot = { key: part, at: now }
      // panelIndex rebuilds its vocabulary with each inventory. Even the
      // same numeric index can now point to a different artifact.
      if (setKey && part && match.index !== undefined && !match.ambiguous) {
        previous = { sets, index: match.index, at: now }
        if (last?.sets === sets && last.index === match.index && recent(last.at))
          index = match.index
      }
    }
    return {
      setKey: set && recent(set.at) ? set.key : undefined,
      slot: slot && recent(slot.at) ? slot.key : undefined,
      index,
    }
  }
}
