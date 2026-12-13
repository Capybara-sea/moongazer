// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { RecipeStatus, RecipesShown, RecipeType } from "@/domain/cooking"
import type { Sort } from "@/lib/sortRows"
import { readStored, writeStored } from "@/lib/storage"

export type RecipeFilter = "all" | RecipeStatus
/** Which recipes the special dish column keeps. */
export type SpecialFilter = "all" | "any" | "had" | "notHad" | "notOwned"
export type RecipeSortKey = "name" | "type" | "level" | "status"

const SHOWN_KEY = "moongazer:cooking:shown"

function storedShown(): RecipesShown {
  const stored = readStored(SHOWN_KEY)?.split(",") ?? []
  return { ended: !stored.includes("-ended"), otherServer: stored.includes("otherServer") }
}

/** How the cooking page is filtered, kept while other pages show; what it shows is remembered. */
type CookingListState = {
  /** A recipe type, or null for every type. */
  type: RecipeType | null
  filter: RecipeFilter
  query: string
  /** The dish column's filter: stars, or 0 for any. */
  rarity: number
  special: SpecialFilter
  sort: Sort<RecipeSortKey>
  shown: RecipesShown
  setType: (type: RecipeType | null) => void
  setFilter: (filter: RecipeFilter) => void
  setQuery: (query: string) => void
  setRarity: (rarity: number) => void
  setSpecial: (special: SpecialFilter) => void
  setSort: (sort: Sort<RecipeSortKey>) => void
  setShown: (shown: RecipesShown) => void
  /** Puts the filters and search back; the sort and what is shown stay. */
  reset: () => void
}

export const useCookingListStore = create<CookingListState>(set => ({
  type: null,
  filter: "all",
  query: "",
  rarity: 0,
  special: "all",
  sort: null,
  shown: storedShown(),
  setType: type => set({ type }),
  setFilter: filter => set({ filter }),
  setQuery: query => set({ query }),
  setRarity: rarity => set({ rarity }),
  setSpecial: special => set({ special }),
  setSort: sort => set({ sort }),
  setShown: shown => {
    writeStored(
      SHOWN_KEY,
      [shown.ended ? "" : "-ended", shown.otherServer ? "otherServer" : ""].join(","),
    )
    set({ shown })
  },
  reset: () => set({ type: null, filter: "all", query: "", rarity: 0, special: "all" }),
}))
