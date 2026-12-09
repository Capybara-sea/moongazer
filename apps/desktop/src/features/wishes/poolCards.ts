// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { TagStyle } from "@/components/Tag"
import {
  UGC_PITY,
  UGC_PITY4,
  type UgcPoolKey,
  type UgcPull,
  type UgcSummary,
  ugcItem,
} from "@/domain/ugcWishes"
import {
  compareIds,
  HARD_PITY,
  type PoolKey,
  type PoolSummary,
  type Pull,
  type Tag,
} from "@/domain/wishes"
import { text } from "@/i18n"
import { formatDateTime } from "@/lib/format"
import { itemView } from "./items"

const t = text.wishes

export type CardKey = PoolKey | `ugc-${UgcPoolKey}`

export type Chip = { label: string; tip: string; tone: TagStyle }

/** A four-star (or the event odes' four-star) inside a run to the top rank. */
export type CardTick = { id: string; name: string; time: number; at: number; gap: number }

/** One of the pool's top rank, with the four-stars that came on the way to it. */
export type CardRow = {
  id: string
  name: string
  icon?: string
  rank: number
  pity: number
  time: number
  tag?: Tag
  ticks: CardTick[]
}

/** What one pool's card shows: the pity, its state, the numbers and the top-rank pulls. */
export type PoolCardModel = {
  key: CardKey
  group: "genshin" | "ugc"
  name: string
  /** The top rank, and the wishes it comes within. */
  top: 4 | 5
  of: number
  novice: boolean
  /** Event banners tag their five-stars and count the featured ones. */
  event: boolean
  total: number
  pity: number
  /** The rank below the top: the wishes since the last of it or better, and the wishes it comes within when known. */
  second: { rank: number; pity: number; of?: number }
  chips: Chip[]
  first?: number
  last?: number
  average?: number
  averageUp?: number
  /** Of each rank shown, best first. */
  counts: { rank: number; count: number }[]
  /** The four-stars since the last of the top rank. */
  current: CardTick[]
  /** Newest first. */
  rows: CardRow[]
}

const ACCENT: TagStyle = { tone: "accent" }
const PLAIN: TagStyle = { outline: true }
const GOLD: TagStyle = { tone: "gold" }

/** The state chips under a pool's pity. */
export function chips(pool: PoolSummary, fate: { points: number; at?: number }): Chip[] {
  const list: Chip[] = []
  if (pool.key === "character" || pool.key === "weapon") {
    const weapon = pool.key === "weapon"
    list.push(
      pool.guaranteed
        ? {
            label: t.row.guaranteed,
            tip: weapon ? t.row.guaranteedWeaponTip : t.row.guaranteedTip,
            tone: ACCENT,
          }
        : { label: t.row.small, tip: weapon ? t.row.smallWeaponTip : t.row.smallTip, tone: PLAIN },
    )
    if (weapon) {
      list.push({
        label: t.row.fate(fate.points),
        tip: fate.at === undefined ? t.row.fateGuess : t.row.fateRead(formatDateTime(fate.at)),
        tone: PLAIN,
      })
    } else {
      list.push({
        label: t.row.radiance(pool.radiance),
        tip: t.row.radianceTip(pool.radiance),
        tone: GOLD,
      })
    }
  }
  if (pool.key === "chronicled" && pool.total > 0 && pool.fives.length === 0) {
    list.push({ label: t.row.noFive, tip: t.row.noFive, tone: PLAIN })
  }
  if (pool.key === "novice" && pool.pity >= HARD_PITY.novice) {
    list.push({ label: t.row.noviceDone, tip: t.row.noviceDone, tone: PLAIN })
  }
  return list
}

type Seconds = { id: string; time: number; pity: number; run?: number; name: string }

/**
 * Splits the four-stars among the runs that ended in each top-rank pull;
 * `tops` and `seconds` newest first. The last list is the current run's.
 */
function runs(tops: readonly { id: string }[], seconds: readonly Seconds[]): CardTick[][] {
  const up = tops.toReversed()
  const out: CardTick[][] = up.map(() => [])
  out.push([])
  let index = 0
  for (const four of seconds.toReversed()) {
    while (index < up.length && compareIds(up[index]?.id ?? "", four.id) < 0) index++
    out[index]?.push({
      id: four.id,
      name: four.name,
      time: four.time,
      at: four.run ?? four.pity,
      gap: four.pity,
    })
  }
  return [...out.slice(0, -1).toReversed(), out.at(-1) ?? []]
}

const named = (pull: Pull) => ({ ...pull, name: itemView(pull.itemId, pull.name).name })

function ugcNamed(pull: UgcPull) {
  const item = ugcItem(pull.itemId)
  return { ...pull, name: item?.name ?? pull.name, icon: item?.icon }
}

export function poolCard(pool: PoolSummary, fate: { points: number; at?: number }): PoolCardModel {
  const novice = pool.key === "novice"
  const ticks = runs(pool.fives, pool.fours.map(named))
  return {
    key: pool.key,
    group: "genshin",
    name: t.pools[pool.key],
    top: 5,
    of: HARD_PITY[pool.key],
    novice,
    event: pool.key === "character" || pool.key === "weapon",
    total: pool.total,
    pity: pool.pity,
    second: { rank: 4, pity: pool.pity4, of: 10 },
    chips: chips(pool, fate),
    first: pool.first,
    last: pool.last,
    average: pool.average,
    averageUp: pool.averageUp,
    counts: [
      { rank: 5, count: pool.fives.length },
      { rank: 4, count: pool.fours.length },
      { rank: 3, count: pool.total - pool.fives.length - pool.fours.length },
    ],
    current: ticks.at(-1) ?? [],
    rows: pool.fives.map((pull, index) => {
      const { name, icon } = itemView(pull.itemId, pull.name)
      return {
        id: pull.id,
        name,
        icon,
        rank: 5,
        pity: pull.pity,
        time: pull.time,
        tag: pull.tag,
        ticks: ticks[index] ?? [],
      }
    }),
  }
}

export function ugcCard(pool: UgcSummary): PoolCardModel {
  const top = pool.top === 4 ? 4 : 5
  const ticks = runs(pool.tops, pool.seconds.map(ugcNamed))
  return {
    key: `ugc-${pool.key}`,
    group: "ugc",
    name: t.ugcPools[pool.key],
    top,
    of: UGC_PITY,
    novice: false,
    event: false,
    total: pool.total,
    pity: pool.pity,
    second: { rank: top - 1, pity: pool.pity2, of: top === 5 ? UGC_PITY4 : undefined },
    chips: [],
    first: pool.first,
    last: pool.last,
    average:
      pool.tops.length > 0
        ? pool.tops.reduce((sum, pull) => sum + pull.pity, 0) / pool.tops.length
        : undefined,
    counts: [5, 4, 3, 2]
      .filter(rank => rank <= top)
      .map(rank => ({ rank, count: pool.counts[rank] ?? 0 })),
    current: ticks.at(-1) ?? [],
    rows: pool.tops.map((pull, index) => {
      const { name, icon } = ugcNamed(pull)
      return {
        id: pull.id,
        name,
        icon,
        rank: pull.rank,
        pity: pull.pity,
        time: pull.time,
        ticks: ticks[index] ?? [],
      }
    }),
  }
}
