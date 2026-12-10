// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { ArcanaFilter } from "@/domain/arcana"

/** How the Lunar Arcana page is filtered, kept while other pages show. */
type ArcanaListState = {
  filter: ArcanaFilter
  setFilter: (filter: ArcanaFilter) => void
  reset: () => void
}

export const useArcanaListStore = create<ArcanaListState>(set => ({
  filter: "all",
  setFilter: filter => set({ filter }),
  reset: () => set({ filter: "all" }),
}))
