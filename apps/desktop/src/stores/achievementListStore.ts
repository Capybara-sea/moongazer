// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { AchievementFilter, AchievementSort } from "@/domain/achievements"
import { readStored, writeStored } from "@/lib/storage"

/** Neither the old `hideHidden` nor 0.2's `showHidden` is read: this one starts unticked. */
const HIDDEN_SHOWN_KEY = "moongazer:achievements:hiddenShown"

/**
 * How the achievements page is filtered and sorted; whether unfinished hidden ones are shown is
 * remembered.
 */
type AchievementListState = {
  /** A goal id, or null for every goal. */
  goal: number | null
  filter: AchievementFilter
  /** A game version, or null for every version. */
  version: string | null
  query: string
  hiddenShown: boolean
  sort: AchievementSort
  setGoal: (goal: number | null) => void
  setFilter: (filter: AchievementFilter) => void
  setVersion: (version: string | null) => void
  setQuery: (query: string) => void
  setHiddenShown: (hiddenShown: boolean) => void
  setSort: (sort: AchievementSort) => void
  /** Shows what a search finds, past every other filter. */
  find: (query: string) => void
  /** Puts the goal, filters and search back, hidden ones unticked; the sort stays. */
  reset: () => void
}

export const useAchievementListStore = create<AchievementListState>((set, get) => ({
  goal: null,
  filter: "all",
  version: null,
  query: "",
  hiddenShown: readStored(HIDDEN_SHOWN_KEY) === "on",
  sort: "game",
  setGoal: goal => set({ goal }),
  setFilter: filter => set({ filter }),
  setVersion: version => set({ version }),
  setQuery: query => set({ query }),
  setHiddenShown: hiddenShown => {
    writeStored(HIDDEN_SHOWN_KEY, hiddenShown ? "on" : "off")
    set({ hiddenShown })
  },
  setSort: sort => set({ sort }),
  find: query => set({ goal: null, filter: "all", version: null, query }),
  reset: () => {
    get().setHiddenShown(false)
    set({ goal: null, filter: "all", version: null, query: "" })
  },
}))
