// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { readStored, writeStored } from "@/lib/storage"

/** Large cards with their materials, or compact ones without. */
export type PlannerView = "cards" | "compact"

const VIEW_KEY = "moongazer:planner:view"

type PlannerViewState = {
  view: PlannerView
  setView: (view: PlannerView) => void
}

/** How the planner shows its goals, remembered for every account. */
export const usePlannerViewStore = create<PlannerViewState>(set => ({
  view: readStored(VIEW_KEY) === "compact" ? "compact" : "cards",
  setView(view) {
    set({ view })
    writeStored(VIEW_KEY, view)
  },
}))
