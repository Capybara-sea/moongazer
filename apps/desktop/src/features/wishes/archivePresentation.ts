// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  itemOf,
  type PoolSummary,
  type Pull,
  RADIANCE_LIMIT,
  type WishRecord,
} from "@/domain/wishes"
import { LOSE } from "@/domain/wishOdds"

export const ARCHIVE_LAYOUTS = ["sequence", "grid", "bars"] as const
export const ODE_LAYOUTS = ["strip", "bars"] as const
export type ArchiveLayout = (typeof ARCHIVE_LAYOUTS)[number]
export type OdeLayout = (typeof ODE_LAYOUTS)[number]
export type ArchiveKind = "characters" | "weapons"
export const PAGE_SIZE = 12

/** Only the layout preference is stored; no UID, wish or derived account statistic. */
export function readLayout(pool: string): ArchiveLayout
export function readLayout<T extends string>(pool: string, choices: readonly [T, ...T[]]): T
export function readLayout(
  pool: string,
  choices: readonly [string, ...string[]] = ARCHIVE_LAYOUTS,
) {
  try {
    const stored = localStorage.getItem(`moongazer:wish-layout:${pool}`)
    return choices.find(choice => choice === stored) ?? choices[0]
  } catch {
    return choices[0]
  }
}
export function saveLayout(pool: string, layout: ArchiveLayout | OdeLayout) {
  try {
    localStorage.setItem(`moongazer:wish-layout:${pool}`, layout)
  } catch {
    // The selection still works in memory when storage is disabled.
  }
}

/** Historical Pull.pity measures exact-rank intervals. The in-progress bar must use that same
 * unit, not PoolSummary.pity4 (four OR five), nor novice.pity (all novice wishes made). */
export function ongoingInterval(pulls: readonly Pull[], rank: 4 | 5): number {
  return pulls.length - 1 - pulls.findLastIndex(pull => pull.rank === rank)
}

export type Fragment = { start: number; end: number; terminal?: Pull }

/** Index existing, oldest-first desktop pulls, without reordering IDs or recalculating pity. */
export function presentPool(pulls: readonly Pull[]) {
  const fragments: Fragment[] = []
  let start = 0
  let scale = 0
  let threes = 0
  let unknown = 0
  let min: number | undefined
  let max: number | undefined
  for (const [i, p] of pulls.entries()) {
    if (p.rank === 3) threes++
    else if (p.rank !== 4 && p.rank !== 5) unknown++
    if (p.rank !== 5) continue
    fragments.push({ start, end: i + 1, terminal: p })
    scale = Math.max(scale, i + 1 - start)
    start = i + 1
    min = Math.min(min ?? p.pity, p.pity)
    max = Math.max(max ?? p.pity, p.pity)
  }
  // Include the in-progress segment, even immediately after a five-star.
  if (pulls.length) {
    fragments.push({ start, end: pulls.length })
    scale = Math.max(scale, pulls.length - start)
  }
  return { fragments: fragments.reverse(), scale, threes, unknown, min, max }
}
export type PoolPresentation = ReturnType<typeof presentPool>

/** These are breakdowns of wish records, not owned characters or refinements from a snapshot. */
export function archiveInventory(records: readonly WishRecord[], kind: ArchiveKind) {
  const counts = new Map<number, { record: WishRecord; count: number }>()
  for (const record of records) {
    if (itemOf(record.itemId)?.kind !== kind) continue
    const item = counts.get(record.itemId)
    if (item) item.count++
    else counts.set(record.itemId, { record, count: 1 })
  }
  return [...counts.values()].sort(
    (a, b) =>
      b.record.rank - a.record.rank || b.count - a.count || a.record.itemId - b.record.itemId,
  )
}

/** Mirror the local forecast state; incomplete records already trigger the archive's common warning. */
export function presentRadiance(pool: PoolSummary) {
  const counter = pool.total ? pool.radiance : undefined
  const guaranteed = pool.total ? pool.guaranteed : undefined
  const chance =
    counter === undefined ? undefined : guaranteed || counter >= RADIANCE_LIMIT ? 1 : 1 - LOSE
  return { counter, guaranteed, chance }
}
