// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatStat, mainStatValue } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import type { ScreenTarget } from "@/lib/backend/artifactScreen"

export function screenTarget(piece: Artifact, key: string): ScreenTarget {
  const { level, slotKey, setKey, mainStatKey, rarity } = piece
  const value = mainStatValue(rarity, mainStatKey, level)
  return {
    character: lookup("characters", key).name,
    slot: text.game.slots[slotKey],
    set: lookup("artifactSets", setKey).name,
    main: [statName(mainStatKey), value === undefined ? "" : formatStat(mainStatKey, value)],
    substats: piece.substats.map(({ key, value }) => [statName(key), formatStat(key, value)]),
  }
}

/** OCR sees the rounded panel only, never the game's unique item identifier.
 * Ignore ownership, locks, roll order and precision beyond the visible digits. */
export function visuallyUnique(piece: Artifact, inventory: readonly Artifact[]) {
  const signature = (item: Artifact) =>
    item.substats.map(({ key, value }) => `${key}=${formatStat(key, value)}`)
  const visible = signature(piece)
  function containsAll(item: Artifact) {
    // A four-line piece can look like a three-line piece if OCR missed
    // the last line. A revealed fourth line may also look active.
    const stats = signature(item)
    const pending = item.substats.length === 3 && item.unactivatedSubstats[0]
    if (pending) stats.push(`${pending.key}=${formatStat(pending.key, pending.value)}`)
    return visible.every(stat => stats.includes(stat))
  }
  return !inventory.some(
    item =>
      item !== piece &&
      item.slotKey === piece.slotKey &&
      item.setKey === piece.setKey &&
      piece.mainStatKey === item.mainStatKey &&
      containsAll(item),
  )
}
