// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { FishingFilter, FishingRegion } from "@/domain/fishing"
import type { Sort } from "@/lib/sortRows"

export type FishingSortKey = "name" | "type" | "region" | "status"

/** How the fishing exchange page is filtered, kept while other pages show. */
type FishingListState = {
  /** Empty for all. */
  regions: readonly FishingRegion[]
  /** Empty for all. */
  filter: readonly FishingFilter[]
  query: string
  sort: Sort<FishingSortKey>
  setRegions: (regions: readonly FishingRegion[]) => void
  setFilter: (filter: readonly FishingFilter[]) => void
  setQuery: (query: string) => void
  setSort: (sort: Sort<FishingSortKey>) => void
  /** Puts the filters and search back; the sort stays. */
  reset: () => void
}

export const useFishingListStore = create<FishingListState>(set => ({
  regions: [],
  filter: [],
  query: "",
  sort: null,
  setRegions: regions => set({ regions }),
  setFilter: filter => set({ filter }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  reset: () => set({ regions: [], filter: [], query: "" }),
}))
