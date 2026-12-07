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
 * Wishes to the pool's top rank, as worked out: no official source says, one
 * guide says 70, and the records seen keep within it (event five-stars after
 * 56–61, standard four-stars after up to 59). The standard ode has no
 * five-star.
 */
export const UGC_PITY = 70
/** The event odes' four-star (or better) comes within 10. */
export const UGC_PITY4 = 10
const TOP: Record<UgcPoolKey, number> = { event: 5, standard: 4 }

export type UgcPull = UgcRecord & {
  /** For one of the pool's top rank: the wishes since the previous one, itself included. */
  pity: number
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
  /** Newest first. */
  tops: UgcPull[]
  /** Of each rank, 5 to 2. */
  counts: Record<number, number>
}

/** Both pools, event first; records oldest first. */
export function summarizeUgc(records: readonly UgcRecord[]): UgcSummary[] {
  return UGC_POOLS.map(key => {
    const top = TOP[key]
    const own = records.filter(record => ugcPoolOf(record.op) === key)
    const tops: UgcPull[] = []
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0 }
    let pity = 0
    for (const record of own) {
      pity++
      counts[record.rank] = (counts[record.rank] ?? 0) + 1
      if (record.rank >= top) {
        tops.push({ ...record, pity })
        pity = 0
      }
    }
    return {
      key,
      top,
      total: own.length,
      first: own[0]?.time,
      last: own.at(-1)?.time,
      pity,
      tops: tops.toReversed(),
      counts,
    }
  })
}
