// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import { create } from "zustand"
import { regionOf } from "@/domain/notices"
import { lang } from "@/i18n"
import { cachedNotices, fetchNotices, type GameNotice, type Region } from "@/lib/backend/notices"

/** The board is read again after this long while the app runs. */
export const NOTICE_REFRESH = 3 * 3_600_000
/**
 * A read this much short of NOTICE_REFRESH old counts as due: the timer starts before the read
 * it waits on ends, so at its next tick that read is a few moments short of the full time.
 */
const SLACK = 60_000

type State = {
  region: Region | null
  notices: GameNotice[]
  fetchedAt: number | null
  failed: boolean
  /** Reads the cached list of `region`, then the board's, unless read for it lately. */
  load: (region: Region) => Promise<void>
}

/** Ignores an answer for a region asked before the one now shown. */
let asked = 0
/** The region being read, so a second asker waits on the same read. */
let reading: Region | null = null

export const useNoticeStore = create<State>((set, get) => ({
  region: null,
  notices: [],
  fetchedAt: null,
  failed: false,
  load: async region => {
    const s = get()
    if (
      s.region === region &&
      s.fetchedAt !== null &&
      Date.now() - s.fetchedAt < NOTICE_REFRESH - SLACK
    ) {
      return
    }
    if (reading === region) return
    reading = region
    const ask = ++asked
    if (s.region !== region) {
      set({ region, notices: [], fetchedAt: null, failed: false })
      try {
        const cached = await cachedNotices(region, lang)
        if (ask === asked && cached.fetchedAt !== null) set(cached)
      } catch {
        // No cache to show; the read below decides.
      }
    }
    try {
      const read = await fetchNotices(region, lang)
      if (ask === asked) set(read)
    } catch {
      if (ask === asked) set({ failed: true })
    } finally {
      if (ask === asked) reading = null
    }
  },
}))

/** The notices for an account's server, read while shown and again every few hours. */
export function useNotices(uid: number | null) {
  const region = regionOf(uid)
  useEffect(() => {
    const load = () => void useNoticeStore.getState().load(region)
    load()
    const timer = setInterval(load, NOTICE_REFRESH)
    return () => clearInterval(timer)
  }, [region])
  return useNoticeStore(s => (s.region === region ? s.notices : NONE))
}

const NONE: GameNotice[] = []
