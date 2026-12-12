// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { RecipeStatus, RecipesShown, RecipeType } from "@/domain/cooking"
import { readStored, writeStored } from "@/lib/storage"

export type RecipeFilter = "all" | RecipeStatus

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
  shown: RecipesShown
  setType: (type: RecipeType | null) => void
  setFilter: (filter: RecipeFilter) => void
  setQuery: (query: string) => void
  setShown: (shown: RecipesShown) => void
  /** Puts the type, filter and search back; what is shown stays. */
  reset: () => void
}

export const useCookingListStore = create<CookingListState>(set => ({
  type: null,
  filter: "all",
  query: "",
  shown: storedShown(),
  setType: type => set({ type }),
  setFilter: filter => set({ filter }),
  setQuery: query => set({ query }),
  setShown: shown => {
    writeStored(
      SHOWN_KEY,
      [shown.ended ? "" : "-ended", shown.otherServer ? "otherServer" : ""].join(","),
    )
    set({ shown })
  },
  reset: () => set({ type: null, filter: "all", query: "" }),
}))
