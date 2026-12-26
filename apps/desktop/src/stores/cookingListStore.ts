// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { RecipeFilters, RecipesShown } from "@/domain/cooking"
import type { Sort } from "@/lib/sortRows"
import { readStored, writeStored } from "@/lib/storage"

export type RecipeSortKey = "name" | "type" | "level" | "status"

const SHOWN_KEY = "moongazer:cooking:shown"

function storedShown(): RecipesShown {
  const stored = readStored(SHOWN_KEY)?.split(",") ?? []
  return { ended: !stored.includes("-ended"), otherServer: stored.includes("otherServer") }
}

/** How the cooking page is filtered, kept while other pages show; what it shows is remembered. */
type CookingListState = RecipeFilters & {
  query: string
  sort: Sort<RecipeSortKey>
  shown: RecipesShown
  setFilters: (filters: Partial<RecipeFilters>) => void
  setQuery: (query: string) => void
  setSort: (sort: Sort<RecipeSortKey>) => void
  setShown: (shown: RecipesShown) => void
  /** Puts the filters and search back; the sort and what is shown stay. */
  reset: () => void
}

const NONE: RecipeFilters = { type: [], status: [], rarity: [], special: [] }

export const useCookingListStore = create<CookingListState>(set => ({
  ...NONE,
  query: "",
  sort: null,
  shown: storedShown(),
  setFilters: filters => set(filters),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  setShown: shown => {
    writeStored(
      SHOWN_KEY,
      [shown.ended ? "" : "-ended", shown.otherServer ? "otherServer" : ""].join(","),
    )
    set({ shown })
  },
  reset: () => set({ ...NONE, query: "" }),
}))
