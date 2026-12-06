// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"

export type BannerFilter = "all" | "character" | "weapon" | "chronicled"
export type HistoryKind = "characters" | "weapons"
export type HistoryStar = "5" | "4"
export type HistorySort = "gap" | "recent" | "count"

/** The wish views' filters, kept while another view or page shows; not across restarts. */
type WishViewsState = {
  bannerFilter: BannerFilter
  /** Only the banners the account pulled on. */
  onlyPulled: boolean
  /** The versions before the latest three are listed too. */
  earlier: boolean
  historyKind: HistoryKind
  historyStar: HistoryStar
  historySort: HistorySort
  /** The banner history's search, apart from the full records' one. */
  historyQuery: string
  /** The full records' ranks shown, 0 for an unknown rank. */
  ranks: ReadonlySet<number>
  query: string
  setBannerFilter: (filter: BannerFilter) => void
  setOnlyPulled: (onlyPulled: boolean) => void
  setEarlier: (earlier: boolean) => void
  setHistoryKind: (kind: HistoryKind) => void
  setHistoryStar: (star: HistoryStar) => void
  setHistorySort: (sort: HistorySort) => void
  setRanks: (ranks: ReadonlySet<number>) => void
  setQuery: (query: string) => void
  setHistoryQuery: (historyQuery: string) => void
  /** Each view's filters and search back to how they start; sorts and the earlier versions stay. */
  resetBanners: () => void
  resetHistory: () => void
  resetRecords: () => void
}

export const useWishViewsStore = create<WishViewsState>(set => ({
  bannerFilter: "all",
  onlyPulled: false,
  earlier: false,
  historyKind: "characters",
  historyStar: "5",
  historySort: "gap",
  historyQuery: "",
  ranks: new Set([5, 4, 0]),
  query: "",
  setBannerFilter: bannerFilter => set({ bannerFilter }),
  setOnlyPulled: onlyPulled => set({ onlyPulled }),
  setEarlier: earlier => set({ earlier }),
  setHistoryKind: historyKind => set({ historyKind }),
  setHistoryStar: historyStar => set({ historyStar }),
  setHistorySort: historySort => set({ historySort }),
  setRanks: ranks => set({ ranks }),
  setQuery: query => set({ query }),
  setHistoryQuery: historyQuery => set({ historyQuery }),
  resetBanners: () => set({ bannerFilter: "all", onlyPulled: false }),
  resetHistory: () => set({ historyKind: "characters", historyStar: "5", historyQuery: "" }),
  resetRecords: () => set({ ranks: new Set([5, 4, 0]), query: "" }),
}))
