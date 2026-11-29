// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import { onIconPrefetch } from "@/lib/backend"
import { useIconStore } from "@/stores/iconStore"

/** After startup, so the first page's own icons come first. */
const START_AFTER_MS = 5000

/** Downloads every icon ahead of time once the app has started, and takes its progress. */
export function IconPrefetch() {
  useEffect(() => {
    const listening = onIconPrefetch(progress => useIconStore.getState().setProgress(progress))
    const timer = setTimeout(() => void useIconStore.getState().start(), START_AFTER_MS)
    return () => {
      clearTimeout(timer)
      void listening.then(stop => stop())
    }
  }, [])
  return null
}
