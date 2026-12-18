// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { QuestFilters } from "@/domain/quests"
import type { Sort } from "@/lib/sortRows"
import { readStored, writeStored } from "@/lib/storage"

export type QuestSortKey = "name" | "city" | "progress" | "status"

const KEYS = {
  onlyChosen: "moongazer:quests:onlyChosen",
  onlyOwned: "moongazer:quests:onlyOwned",
  peekAll: "moongazer:quests:peekAll",
}
const stored = (key: string) => readStored(key) === "true"
const store = (key: string, on: boolean) => writeStored(key, String(on))

/** How the quests page is filtered, kept while other pages show; the ticks are remembered. */
type QuestListState = QuestFilters & {
  sort: Sort<QuestSortKey>
  /** Whether every summary shows, spoiler or not. */
  peekAll: boolean
  setKind: (kind: QuestFilters["kind"]) => void
  setCity: (city: QuestFilters["city"]) => void
  setStatus: (status: QuestFilters["status"]) => void
  setQuery: (query: string) => void
  setOnlyChosen: (onlyChosen: boolean) => void
  setOnlyOwned: (onlyOwned: boolean) => void
  setPeekAll: (peekAll: boolean) => void
  setSort: (sort: Sort<QuestSortKey>) => void
  /** The series shown open, by their items' keys, and the entries, by their first main quest. */
  open: ReadonlySet<string>
  toggle: (key: string) => void
  /** Puts the filters, ticks and search back; the sort, summaries and what is open stay. */
  reset: () => void
}

export const useQuestListStore = create<QuestListState>(set => ({
  kind: "all",
  city: [],
  status: [],
  query: "",
  onlyChosen: stored(KEYS.onlyChosen),
  onlyOwned: stored(KEYS.onlyOwned),
  peekAll: stored(KEYS.peekAll),
  sort: null,
  setKind: kind => set({ kind }),
  setCity: city => set({ city }),
  setStatus: status => set({ status }),
  setQuery: query => set({ query }),
  setOnlyChosen: onlyChosen => {
    store(KEYS.onlyChosen, onlyChosen)
    set({ onlyChosen })
  },
  setOnlyOwned: onlyOwned => {
    store(KEYS.onlyOwned, onlyOwned)
    set({ onlyOwned })
  },
  setPeekAll: peekAll => {
    store(KEYS.peekAll, peekAll)
    set({ peekAll })
  },
  setSort: sort => set({ sort }),
  open: new Set(),
  toggle: key =>
    set(({ open }) => {
      const next = new Set(open)
      if (!next.delete(key)) next.add(key)
      return { open: next }
    }),
  reset: () => {
    store(KEYS.onlyChosen, false)
    store(KEYS.onlyOwned, false)
    set({ kind: "all", city: [], status: [], query: "", onlyChosen: false, onlyOwned: false })
  },
}))
