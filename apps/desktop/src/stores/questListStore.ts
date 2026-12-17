// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { QuestFilters } from "@/domain/quests"
import type { Sort } from "@/lib/sortRows"

export type QuestSortKey = "name" | "city" | "progress" | "status"

/** How the quests page is filtered, kept while other pages show. */
type QuestListState = QuestFilters & {
  sort: Sort<QuestSortKey>
  setKind: (kind: QuestFilters["kind"]) => void
  setCity: (city: QuestFilters["city"]) => void
  setStatus: (status: QuestFilters["status"]) => void
  setQuery: (query: string) => void
  setSort: (sort: Sort<QuestSortKey>) => void
  /** The series shown open, by their items' keys, and the entries, by their first main quest. */
  open: ReadonlySet<string>
  toggle: (key: string) => void
  /** Puts the filters and search back; the sort and what is open stay. */
  reset: () => void
}

export const useQuestListStore = create<QuestListState>(set => ({
  kind: "all",
  city: [],
  status: [],
  query: "",
  sort: null,
  setKind: kind => set({ kind }),
  setCity: city => set({ city }),
  setStatus: status => set({ status }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  open: new Set(),
  toggle: key =>
    set(({ open }) => {
      const next = new Set(open)
      if (!next.delete(key)) next.add(key)
      return { open: next }
    }),
  reset: () => set({ kind: "all", city: [], status: [], query: "" }),
}))
