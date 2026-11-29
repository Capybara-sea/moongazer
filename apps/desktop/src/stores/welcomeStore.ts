// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { readStored, writeStored } from "@/lib/storage"

/** Set once the guide was finished or skipped; it then opens only from About. */
const DONE_KEY = "moongazer:welcome:done"

type WelcomeState = {
  open: boolean
  show: () => void
  /** Finished, skipped or closed: each counts as seen. */
  finish: () => void
}

export const useWelcomeStore = create<WelcomeState>(set => ({
  open: false,
  show: () => set({ open: true }),
  finish() {
    writeStored(DONE_KEY, "yes")
    set({ open: false })
  },
}))

export function welcomeSeen() {
  return readStored(DONE_KEY) !== null
}
