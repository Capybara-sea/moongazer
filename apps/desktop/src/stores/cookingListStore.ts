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
  /** Each dish's special dish is listed under it. */
  specials: boolean
  setType: (type: RecipeType | null) => void
  setFilter: (filter: RecipeFilter) => void
  setSpecials: (specials: boolean) => void
}

export const useCookingListStore = create<CookingListState>(set => ({
  type: null,
  filter: "all",
  specials: true,
  setType: type => set({ type }),
  setFilter: filter => set({ filter }),
  setSpecials: specials => set({ specials }),
}))
