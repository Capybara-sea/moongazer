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
  setCity: (city: string) => void
  setStatus: (status: QuestFilters["status"]) => void
  setQuery: (query: string) => void
  setSort: (sort: Sort<QuestSortKey>) => void
  /** Puts the filters and search back; the sort stays. */
  reset: () => void
}

export const useQuestListStore = create<QuestListState>(set => ({
  kind: "all",
  city: "all",
  status: "all",
  query: "",
  sort: null,
  setKind: kind => set({ kind }),
  setCity: city => set({ city }),
  setStatus: status => set({ status }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  reset: () => set({ kind: "all", city: "all", status: "all", query: "" }),
}))
