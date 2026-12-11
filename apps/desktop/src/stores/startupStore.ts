// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import {
  getStartWithWindows,
  type Startup,
  setStartWithWindows,
  toBackendError,
} from "@/lib/backend"

type StartupState = {
  /** How Windows starts the app; null until read. The registry holds it. */
  startup: Startup | null
  error: { saving: boolean; message: string } | null
  load: () => Promise<void>
  save: (startup: Startup) => Promise<void>
}

export const useStartupStore = create<StartupState>((set, get) => ({
  startup: null,
  error: null,

  async load() {
    try {
      set({ startup: await getStartWithWindows(), error: null })
    } catch (error) {
      set({ error: { saving: false, message: toBackendError(error).message } })
    }
  },

  async save(startup) {
    const before = get().startup
    set({ startup, error: null })
    try {
      await setStartWithWindows(startup)
    } catch (error) {
      set({ startup: before, error: { saving: true, message: toBackendError(error).message } })
    }
  },
}))
