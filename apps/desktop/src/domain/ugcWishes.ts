// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Miliastra Wonderland's wish history ("odes") worked out: the standard ode's
 * and the event odes' pity. The event odes' kinds (20011, 20012, 20021…)
 * count as one pool, as their records show: every gap between their
 * five-stars and four-stars stays within the pity counted across all of them.
 */

import { wishes as data } from "@/domain/gameData"

export type UgcRecord = {
  /** The game's record id, as text: it does not fit a number. */
  id: string
  /** `op_gacha_type`: 1000 the standard ode, the others event odes. */
  op: number
  itemId: number
  /** As stored, else by the item id; 0 when neither knows it. */
  rank: number
  /** Unix milliseconds. */
  time: number
  /** As the source wrote it (the game's history: in English). */
  name: string
}

export type UgcItem = { name: string; rank: number; icon?: string }

const ITEMS: Record<string, UgcItem> = data.ugcItems

export function ugcItem(itemId: number): UgcItem | undefined {
  return ITEMS[itemId]
}

/** Every Wonderland item's rank by id, for an export to fill in what the game's history left empty. */
export function ugcRanks(): Record<number, number> {
  return Object.fromEntries(Object.entries(ITEMS).map(([id, item]) => [id, item.rank]))
}

export const UGC_POOLS = ["event", "standard"] as const
export type UgcPoolKey = (typeof UGC_POOLS)[number]

export const ugcPoolOf = (op: number): UgcPoolKey => (op === 1000 ? "standard" : "event")

/**
 * Wishes to the pool's top rank, as the odes' details in game say: a
 * five-star in the event odes, a four-star in the standard ode (which has no
 * five-star).
 */
export const UGC_PITY = 70
/** The event odes' four-star (or better) comes within 10. */
export const UGC_PITY4 = 10
const TOP: Record<UgcPoolKey, number> = { event: 5, standard: 4 }

export type UgcPull = UgcRecord & {
  /** The wishes since the previous one of its rank or better, itself included. */
  pity: number
  /** For a four-star in the event odes: the wishes since the previous five-star, itself included. */
  run?: number
}

export type UgcSummary = {
  key: UgcPoolKey
  /** Its best rank: 5 for the event odes, 4 for the standard. */
  top: number
  total: number
  first?: number
  last?: number
  /** Wishes since the last of the top rank. */
  pity: number
  /** Wishes since the last of the rank below the top, or better. */
  pity2: number
  /** Newest first. */
  tops: UgcPull[]
  /** The event odes' four-stars, newest first; none for the standard ode. */
  seconds: UgcPull[]
  /** Of each rank, 5 to 2. */
  counts: Record<number, number>
}

/** Both pools, event first; records oldest first. */
export function summarizeUgc(records: readonly UgcRecord[]): UgcSummary[] {
  return UGC_POOLS.map(key => {
    const top = TOP[key]
    const own = records.filter(record => ugcPoolOf(record.op) === key)
    const tops: UgcPull[] = []
    const seconds: UgcPull[] = []
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0 }
    let pity = 0
    let pity2 = 0
    for (const record of own) {
      pity++
      pity2++
      counts[record.rank] = (counts[record.rank] ?? 0) + 1
      if (record.rank >= top) {
        tops.push({ ...record, pity })
        pity = 0
        pity2 = 0
      } else if (record.rank === top - 1) {
        if (top === 5) seconds.push({ ...record, pity: pity2, run: pity })
        pity2 = 0
      }
    }
    return {
      key,
      top,
      total: own.length,
      first: own[0]?.time,
      last: own.at(-1)?.time,
      pity,
      pity2,
      tops: tops.toReversed(),
      seconds: seconds.toReversed(),
      counts,
    }
  })
}
