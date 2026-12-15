// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { CodexFilters } from "@/domain/furnishingCodex"
import type { Sort } from "@/lib/sortRows"

export type CodexSortKey = "name" | "have" | "blueprint"

/** How the furnishing archive is filtered, kept while other pages show. */
type FurnishingCodexState = CodexFilters & {
  sort: Sort<CodexSortKey>
  setFilters: (filters: Partial<CodexFilters>) => void
  setSort: (sort: Sort<CodexSortKey>) => void
  /** Puts the filters and search back; the sort stays. */
  reset: () => void
}

const NONE: CodexFilters = {
  category: null,
  place: "all",
  rarity: 0,
  origin: "all",
  blueprint: "all",
  query: "",
}

export const useFurnishingCodexStore = create<FurnishingCodexState>(set => ({
  ...NONE,
  sort: null,
  setFilters: filters => set(filters),
  setSort: sort => set({ sort }),
  reset: () => set(NONE),
}))
