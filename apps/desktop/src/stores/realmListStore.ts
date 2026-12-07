// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"

export type FurnishingListView = "sets" | "characters" | "furnishings"
/** Which sets the by-set view lists: those with primogems to claim, all, or those not learned. */
export type SetFilter = "claimable" | "all" | "notLearned"
export type SpincrystalFilter = "all" | "placed" | "bag" | "none"

/** How the furnishing sets and spincrystals pages are filtered, kept while other pages show. */
type RealmListState = {
  view: FurnishingListView
  sets: SetFilter
  query: string
  /** The furnishings view lists only what the bag lacks. */
  onlyShort: boolean
  /** The set row opened, by suite id. */
  open: number | null
  /** A spincrystal area id, or null for every area. */
  area: number | null
  filter: SpincrystalFilter
  /** The spincrystals page's search, apart from the furnishing sets' one. */
  crystalQuery: string
  setView: (view: FurnishingListView) => void
  setSets: (sets: SetFilter) => void
  setQuery: (query: string) => void
  setOnlyShort: (onlyShort: boolean) => void
  setOpen: (open: number | null) => void
  setArea: (area: number | null) => void
  setFilter: (filter: SpincrystalFilter) => void
  setCrystalQuery: (crystalQuery: string) => void
  /** Puts the furnishing sets' filters and search back; the view and the open row stay. */
  resetSets: () => void
  /** Puts the spincrystals' filters and search back. */
  resetCrystals: () => void
}

export const useRealmListStore = create<RealmListState>(set => ({
  view: "sets",
  sets: "all",
  query: "",
  onlyShort: true,
  open: null,
  area: null,
  filter: "all",
  crystalQuery: "",
  setView: view => set({ view }),
  setSets: sets => set({ sets }),
  setQuery: query => set({ query }),
  setOnlyShort: onlyShort => set({ onlyShort }),
  setOpen: open => set({ open }),
  setArea: area => set({ area }),
  setFilter: filter => set({ filter }),
  setCrystalQuery: crystalQuery => set({ crystalQuery }),
  resetSets: () => set({ sets: "all", query: "", onlyShort: true }),
  resetCrystals: () => set({ area: null, filter: "all", crystalQuery: "" }),
}))
