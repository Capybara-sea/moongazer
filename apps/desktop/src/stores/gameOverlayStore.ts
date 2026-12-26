// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"

type State = {
  enabled: boolean
  error?: string
  report: (error?: string) => void
  toggle: () => void
  clear: () => void
}

export const useGameOverlayStore = create<State>(set => ({
  enabled: false,
  report: error => set({ error }),
  toggle: () => set(state => ({ enabled: !state.enabled, error: undefined })),
  clear: () => set({ enabled: false, error: undefined }),
}))
