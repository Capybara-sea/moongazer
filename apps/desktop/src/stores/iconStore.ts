// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { allIcons } from "@/domain/iconList"
import { type IconPrefetch, prefetchIcons, stopIconPrefetch, toBackendError } from "@/lib/backend"
import { readStored, writeStored } from "@/lib/storage"

const PREFETCH_KEY = "moongazer:icons:prefetch"

type IconState = {
  /** Downloads every icon not cached yet at each start; on unless turned off. */
  prefetch: boolean
  /** The current or last download's progress; null before one ran this time. */
  progress: IconPrefetch | null
  /** Why the download could not start. */
  error: string | null
  setPrefetch: (on: boolean) => void
  /** Starts the download if it is on. */
  start: () => Promise<void>
  setProgress: (progress: IconPrefetch) => void
}

export const useIconStore = create<IconState>((set, get) => ({
  prefetch: readStored(PREFETCH_KEY) !== "off",
  progress: null,
  error: null,

  setPrefetch(on) {
    writeStored(PREFETCH_KEY, on ? "on" : "off")
    set({ prefetch: on, progress: null, error: null })
    if (on) {
      void get().start()
    } else {
      stopIconPrefetch().catch(() => {
        // The download then runs to its end; nothing to show for it.
      })
    }
  },

  async start() {
    if (!get().prefetch) return
    try {
      const progress = await prefetchIcons(allIcons())
      if (get().prefetch) set({ progress, error: null })
    } catch (error) {
      set({ error: toBackendError(error).message })
    }
  },

  setProgress(progress) {
    if (get().prefetch) set({ progress })
  },
}))
