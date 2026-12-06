// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { RecipeStatus, RecipeType } from "@/domain/cooking"

export type RecipeFilter = "all" | RecipeStatus

/** How the cooking page is filtered, kept while other pages show. */
type CookingListState = {
  /** A recipe type, or null for every type. */
  type: RecipeType | null
  filter: RecipeFilter
  query: string
  /** Each dish's special dish is listed under it. */
  specials: boolean
  setType: (type: RecipeType | null) => void
  setFilter: (filter: RecipeFilter) => void
  setQuery: (query: string) => void
  setSpecials: (specials: boolean) => void
  /** Puts the type, filter and search back; whether special dishes show stays. */
  reset: () => void
}

export const useCookingListStore = create<CookingListState>(set => ({
  type: null,
  filter: "all",
  query: "",
  specials: true,
  setType: type => set({ type }),
  setFilter: filter => set({ filter }),
  setQuery: query => set({ query }),
  setSpecials: specials => set({ specials }),
  reset: () => set({ type: null, filter: "all", query: "" }),
}))
