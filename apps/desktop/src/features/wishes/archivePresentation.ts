// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type PoolSummary, RADIANCE_LIMIT } from "@/domain/wishes"
import { LOSE } from "@/domain/wishOdds"

/** The runs the sequence and the bars show at a time. */
export const PAGE_SIZE = 12

type Ranked = { rank: number }

/** The wishes since the last of exactly this rank, as each pull's own `pity` counts them. */
export function ongoingInterval(pulls: readonly Ranked[], rank: number): number {
  return pulls.length - 1 - pulls.findLastIndex(pull => pull.rank === rank)
}

export type Fragment<T> = { start: number; end: number; terminal?: T }

/** The pulls, oldest first, cut into runs that each end in one of the top rank; the current run first. */
export function presentPool<T extends Ranked>(pulls: readonly T[], top = 5): PoolPresentation<T> {
  const fragments: Fragment<T>[] = []
  let start = 0
  let scale = 0
  for (const [i, pull] of pulls.entries()) {
    if (pull.rank < top) continue
    fragments.push({ start, end: i + 1, terminal: pull })
    scale = Math.max(scale, i + 1 - start)
    start = i + 1
  }
  // Include the in-progress run, even right after one of the top rank.
  if (pulls.length) {
    fragments.push({ start, end: pulls.length })
    scale = Math.max(scale, pulls.length - start)
  }
  return { fragments: fragments.reverse(), scale }
}
export type PoolPresentation<T> = { fragments: Fragment<T>[]; scale: number }

/** The character banner's Radiance as the wish forecast models it; nothing before any record. */
export function presentRadiance(pool: PoolSummary) {
  const counter = pool.total ? pool.radiance : undefined
  const guaranteed = pool.total ? pool.guaranteed : undefined
  const chance =
    counter === undefined ? undefined : guaranteed || counter >= RADIANCE_LIMIT ? 1 : 1 - LOSE
  return { counter, guaranteed, chance }
}
export type Radiance = ReturnType<typeof presentRadiance>

/** Radiance's counter out of its limit; nothing while it is not known. */
export function radianceCount(value: Radiance) {
  return value.counter === undefined ? undefined : `${value.counter}/${RADIANCE_LIMIT}`
}
