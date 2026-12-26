// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { SpincrystalStatus } from "@/domain/spincrystals"
import type { Sort } from "@/lib/sortRows"

/** The furnishings page's tabs: the gift sets and the archive of every furnishing. */
export type FurnishingTab = "sets" | "codex"
export type FurnishingListView = "sets" | "characters" | "furnishings"
/** Which sets every view is of: those with primogems to claim, all, or those not learned. */
export type SetFilter = "claimable" | "all" | "notLearned"
export type SetPlace = "indoor" | "outdoor"
export type GettingFilter = "craft" | "buy" | "blueprint"
export type SetSortKey = "name" | "short" | "claimable"
export type UnitSortKey = "name" | "need" | "have" | "short"
export type SpincrystalSortKey = "label" | "song" | "hint" | "status"

/** How the furnishing sets and spincrystals pages are filtered, kept while other pages show. */
type RealmListState = {
  /** The furnishings page's tab last shown, which its card on the collection's overview opens. */
  tab: FurnishingTab
  view: FurnishingListView
  sets: SetFilter
  query: string
  /** The furnishings view lists only what the bag lacks. */
  onlyShort: boolean
  /** The sets view's column filter, indoor or outdoor sets; empty for all. */
  place: readonly SetPlace[]
  /** The furnishings view's column filter, how each is come by; empty for all. */
  getting: readonly GettingFilter[]
  setSort: Sort<SetSortKey>
  unitSort: Sort<UnitSortKey>
  /** The set row opened, by suite id. */
  open: number | null
  /** The spincrystals' area column's filter, by area id; empty for all. */
  areas: readonly number[]
  /** The spincrystals' status column's filter; empty for all. */
  filter: readonly SpincrystalStatus[]
  /** The spincrystals page's search, apart from the furnishing sets' one. */
  crystalQuery: string
  crystalSort: Sort<SpincrystalSortKey>
  setTab: (tab: FurnishingTab) => void
  setView: (view: FurnishingListView) => void
  setSets: (sets: SetFilter) => void
  setQuery: (query: string) => void
  setOnlyShort: (onlyShort: boolean) => void
  setPlace: (place: readonly SetPlace[]) => void
  setGetting: (getting: readonly GettingFilter[]) => void
  setSetSort: (setSort: Sort<SetSortKey>) => void
  setUnitSort: (unitSort: Sort<UnitSortKey>) => void
  setOpen: (open: number | null) => void
  setAreas: (areas: readonly number[]) => void
  setFilter: (filter: readonly SpincrystalStatus[]) => void
  setCrystalQuery: (crystalQuery: string) => void
  setCrystalSort: (crystalSort: Sort<SpincrystalSortKey>) => void
  /** Puts the furnishing sets' filters and search back; the view, sorts and open row stay. */
  resetSets: () => void
  /** Puts the spincrystals' filters and search back; the sort stays. */
  resetCrystals: () => void
}

export const useRealmListStore = create<RealmListState>(set => ({
  tab: "sets",
  view: "sets",
  sets: "all",
  query: "",
  onlyShort: true,
  place: [],
  getting: [],
  setSort: null,
  unitSort: null,
  open: null,
  areas: [],
  filter: [],
  crystalQuery: "",
  crystalSort: null,
  setTab: tab => set({ tab }),
  setView: view => set({ view }),
  setSets: sets => set({ sets }),
  setQuery: query => set({ query }),
  setOnlyShort: onlyShort => set({ onlyShort }),
  setPlace: place => set({ place }),
  setGetting: getting => set({ getting }),
  setSetSort: setSort => set({ setSort }),
  setUnitSort: unitSort => set({ unitSort }),
  setOpen: open => set({ open }),
  setAreas: areas => set({ areas }),
  setFilter: filter => set({ filter }),
  setCrystalQuery: crystalQuery => set({ crystalQuery }),
  setCrystalSort: crystalSort => set({ crystalSort }),
  resetSets: () => set({ sets: "all", query: "", onlyShort: true, place: [], getting: [] }),
  resetCrystals: () => set({ areas: [], filter: [], crystalQuery: "" }),
}))
