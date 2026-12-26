// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { readStored, writeStored } from "@/lib/storage"

/** Large cards with their materials, or compact ones without. */
export type PlannerView = "cards" | "compact"

const VIEW_KEY = "moongazer:planner:view"

type PlannerViewState = {
  view: PlannerView
  /** Whether the completed goals are shown; folded again at each start. */
  doneOpen: boolean
  setView: (view: PlannerView) => void
  setDoneOpen: (open: boolean) => void
}

/** How the planner shows its goals, for every account; the view is remembered. */
export const usePlannerViewStore = create<PlannerViewState>(set => ({
  view: readStored(VIEW_KEY) === "compact" ? "compact" : "cards",
  doneOpen: false,
  setView(view) {
    set({ view })
    writeStored(VIEW_KEY, view)
  },
  setDoneOpen: doneOpen => set({ doneOpen }),
}))
