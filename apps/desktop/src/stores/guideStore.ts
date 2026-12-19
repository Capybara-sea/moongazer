// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { lang } from "@/i18n"
import { GUIDE_SITES, type GuideSite } from "@/lib/backend"
import { readStored, writeStored } from "@/lib/storage"

const KEY = "moongazer:guides:sources"
/** The settings card's link: #/settings/<this>. */
export const GUIDE_SETTINGS = "guides"
/** Before the user picks any: the sites the UI language's players use. */
const DEFAULTS: Record<typeof lang, readonly GuideSite[]> = {
  zh: ["bilibili", "miyoushe"],
  en: ["youtube", "hoyolab"],
}

function initialSites() {
  const stored = readStored(KEY)
  // An empty list means the user hid every source. Only a missing preference follows the UI language.
  if (stored === null) return DEFAULTS[lang]
  const selected = stored.split(",")
  return GUIDE_SITES.filter(site => selected.includes(site))
}

type GuideState = {
  sites: readonly GuideSite[]
  setEnabled: (site: GuideSite, enabled: boolean) => void
}

export const useGuideStore = create<GuideState>((set, get) => ({
  sites: initialSites(),
  setEnabled: (site, enabled) => {
    const current = get().sites
    const sites = GUIDE_SITES.filter(id => (id === site ? enabled : current.includes(id)))
    writeStored(KEY, sites.join(","))
    set({ sites })
  },
}))
