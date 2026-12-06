// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { WeaponType } from "@/domain/elements"

export type WeaponSort = "rarity" | "level" | "refinement"
export type WeaponView = "cards" | "table"

/** How the weapons are shown, filtered and sorted. */
type WeaponListState = {
  /** null shows every type. */
  type: WeaponType | null
  onlyFree: boolean
  query: string
  sort: WeaponSort
  view: WeaponView
  setType: (type: WeaponType | null) => void
  setOnlyFree: (onlyFree: boolean) => void
  setQuery: (query: string) => void
  setSort: (sort: WeaponSort) => void
  setView: (view: WeaponView) => void
  /** Puts the filters and search back; the sort and view stay. */
  reset: () => void
}

export const useWeaponListStore = create<WeaponListState>(set => ({
  type: null,
  onlyFree: false,
  query: "",
  sort: "rarity",
  view: "cards",
  setType: type => set({ type }),
  setOnlyFree: onlyFree => set({ onlyFree }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  setView: view => set({ view }),
  reset: () => set({ type: null, onlyFree: false, query: "" }),
}))
