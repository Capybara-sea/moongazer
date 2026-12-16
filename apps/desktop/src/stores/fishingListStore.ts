// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { FishingFilter } from "@/domain/fishing"

/** How the fishing exchange page is filtered, kept while other pages show. */
type FishingListState = {
  filter: FishingFilter
  query: string
  setFilter: (filter: FishingFilter) => void
  setQuery: (query: string) => void
  reset: () => void
}

export const useFishingListStore = create<FishingListState>(set => ({
  filter: "all",
  query: "",
  setFilter: filter => set({ filter }),
  setQuery: query => set({ query }),
  reset: () => set({ filter: "all", query: "" }),
}))
