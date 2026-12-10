// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { readStored, writeStored } from "@/lib/storage"

export type CardView = "list" | "grid" | "bar"
export type CardStat = "stats" | "ratio"

const VIEWS_KEY = "moongazer:wishes:cardViews"
const STATS_KEY = "moongazer:wishes:cardStats"

function readMap<T extends string>(key: string, allowed: readonly T[]): Record<string, T> {
  try {
    const value: unknown = JSON.parse(readStored(key) ?? "{}")
    if (typeof value !== "object" || value === null) return {}
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, T] =>
        allowed.some(option => option === entry[1]),
      ),
    )
  } catch {
    // Unreadable: the defaults.
    return {}
  }
}

/** How each wish pool's card shows its pulls and numbers, remembered by pool. */
type PoolCardState = {
  views: Record<string, CardView>
  stats: Record<string, CardStat>
  setView: (pool: string, view: CardView) => void
  setStat: (pool: string, stat: CardStat) => void
}

export const usePoolCardStore = create<PoolCardState>((set, get) => ({
  views: readMap(VIEWS_KEY, ["list", "grid", "bar"]),
  stats: readMap(STATS_KEY, ["stats", "ratio"]),
  setView(pool, view) {
    const views = { ...get().views, [pool]: view }
    set({ views })
    writeStored(VIEWS_KEY, JSON.stringify(views))
  },
  setStat(pool, stat) {
    const stats = { ...get().stats, [pool]: stat }
    set({ stats })
    writeStored(STATS_KEY, JSON.stringify(stats))
  },
}))
