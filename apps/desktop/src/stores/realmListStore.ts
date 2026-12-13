// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { Sort } from "@/lib/sortRows"

export type FurnishingListView = "sets" | "characters" | "furnishings"
/** Which sets every view is of: those with primogems to claim, all, or those not learned. */
export type SetFilter = "claimable" | "all" | "notLearned"
export type SpincrystalFilter = "all" | "placed" | "bag" | "none"
export type SetPlace = "all" | "indoor" | "outdoor"
export type GettingFilter = "all" | "craft" | "buy" | "blueprint"
export type SetSortKey = "name" | "short" | "claimable"
export type UnitSortKey = "name" | "need" | "have" | "short"
export type SpincrystalSortKey = "label" | "song" | "hint" | "status"

/** How the furnishing sets and spincrystals pages are filtered, kept while other pages show. */
type RealmListState = {
  view: FurnishingListView
  sets: SetFilter
  query: string
  /** The furnishings view lists only what the bag lacks. */
  onlyShort: boolean
  /** The sets view's column filter: indoor or outdoor sets. */
  place: SetPlace
  /** The furnishings view's column filter: how each is come by. */
  getting: GettingFilter
  setSort: Sort<SetSortKey>
  unitSort: Sort<UnitSortKey>
  /** The set row opened, by suite id. */
  open: number | null
  /** A spincrystal area id, or null for every area. */
  area: number | null
  filter: SpincrystalFilter
  /** The spincrystals page's search, apart from the furnishing sets' one. */
  crystalQuery: string
  crystalSort: Sort<SpincrystalSortKey>
  setView: (view: FurnishingListView) => void
  setSets: (sets: SetFilter) => void
  setQuery: (query: string) => void
  setOnlyShort: (onlyShort: boolean) => void
  setPlace: (place: SetPlace) => void
  setGetting: (getting: GettingFilter) => void
  setSetSort: (setSort: Sort<SetSortKey>) => void
  setUnitSort: (unitSort: Sort<UnitSortKey>) => void
  setOpen: (open: number | null) => void
  setArea: (area: number | null) => void
  setFilter: (filter: SpincrystalFilter) => void
  setCrystalQuery: (crystalQuery: string) => void
  setCrystalSort: (crystalSort: Sort<SpincrystalSortKey>) => void
  /** Puts the furnishing sets' filters and search back; the view, sorts and open row stay. */
  resetSets: () => void
  /** Puts the spincrystals' filters and search back; the sort stays. */
  resetCrystals: () => void
}

export const useRealmListStore = create<RealmListState>(set => ({
  view: "sets",
  sets: "all",
  query: "",
  onlyShort: true,
  place: "all",
  getting: "all",
  setSort: null,
  unitSort: null,
  open: null,
  area: null,
  filter: "all",
  crystalQuery: "",
  crystalSort: null,
  setView: view => set({ view }),
  setSets: sets => set({ sets }),
  setQuery: query => set({ query }),
  setOnlyShort: onlyShort => set({ onlyShort }),
  setPlace: place => set({ place }),
  setGetting: getting => set({ getting }),
  setSetSort: setSort => set({ setSort }),
  setUnitSort: unitSort => set({ unitSort }),
  setOpen: open => set({ open }),
  setArea: area => set({ area }),
  setFilter: filter => set({ filter }),
  setCrystalQuery: crystalQuery => set({ crystalQuery }),
  setCrystalSort: crystalSort => set({ crystalSort }),
  resetSets: () => set({ sets: "all", query: "", onlyShort: true, place: "all", getting: "all" }),
  resetCrystals: () => set({ area: null, filter: "all", crystalQuery: "" }),
}))
