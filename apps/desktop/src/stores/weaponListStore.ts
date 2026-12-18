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
  /** At most one of the two equipped filters is on. */
  onlyEquipped: boolean
  onlyFree: boolean
  onlyUnleveled: boolean
  query: string
  sort: WeaponSort
  /** Highest first. */
  desc: boolean
  view: WeaponView
  setType: (type: WeaponType | null) => void
  setOnlyEquipped: (onlyEquipped: boolean) => void
  setOnlyFree: (onlyFree: boolean) => void
  setOnlyUnleveled: (onlyUnleveled: boolean) => void
  setQuery: (query: string) => void
  setSort: (sort: WeaponSort) => void
  setDesc: (desc: boolean) => void
  setView: (view: WeaponView) => void
  /** Puts the filters and search back; the sort and view stay. */
  reset: () => void
}

export const useWeaponListStore = create<WeaponListState>(set => ({
  type: null,
  onlyEquipped: false,
  onlyFree: false,
  onlyUnleveled: false,
  query: "",
  sort: "rarity",
  desc: true,
  view: "cards",
  setType: type => set({ type }),
  setOnlyEquipped: onlyEquipped =>
    set(onlyEquipped ? { onlyEquipped, onlyFree: false } : { onlyEquipped }),
  setOnlyFree: onlyFree => set(onlyFree ? { onlyFree, onlyEquipped: false } : { onlyFree }),
  setOnlyUnleveled: onlyUnleveled => set({ onlyUnleveled }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  setDesc: desc => set({ desc }),
  setView: view => set({ view }),
  reset: () =>
    set({ type: null, onlyEquipped: false, onlyFree: false, onlyUnleveled: false, query: "" }),
}))
