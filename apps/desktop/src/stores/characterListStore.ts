// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { Element } from "@/domain/elements"

export type CharacterSort = "level" | "rarity" | "constellation" | "mark"
export type CharacterView = "cards" | "list"
export type CharacterRarity = 4 | 5
export const DETAIL_VIEWS = ["overview", "artifacts", "loadouts"] as const
export type DetailView = (typeof DETAIL_VIEWS)[number]

/**
 * How the character list is filtered, sorted and shown. The detail page's
 * avatar column and its previous and next buttons follow the same order.
 */
type CharacterListState = {
  /** null shows every element. */
  element: Element | null
  /** null shows both rarities. */
  rarity: CharacterRarity | null
  /** A set key; null shows every set. */
  set: string | null
  query: string
  sort: CharacterSort
  view: CharacterView
  /** The detail page's tab, kept while going from one character to the next. */
  detailView: DetailView
  setElement: (element: Element | null) => void
  setRarity: (rarity: CharacterRarity | null) => void
  setSet: (set: string | null) => void
  setQuery: (query: string) => void
  setSort: (sort: CharacterSort) => void
  setView: (view: CharacterView) => void
  setDetailView: (detailView: DetailView) => void
  /** Puts the filters and search back; the sort and view stay. */
  reset: () => void
}

export const useCharacterListStore = create<CharacterListState>(set => ({
  element: null,
  rarity: null,
  set: null,
  query: "",
  sort: "level",
  view: "cards",
  detailView: "overview",
  setElement: element => set({ element }),
  setRarity: rarity => set({ rarity }),
  setSet: picked => set({ set: picked }),
  setQuery: query => set({ query }),
  setSort: sort => set({ sort }),
  setView: view => set({ view }),
  setDetailView: detailView => set({ detailView }),
  reset: () => set({ element: null, rarity: null, set: null, query: "" }),
}))
