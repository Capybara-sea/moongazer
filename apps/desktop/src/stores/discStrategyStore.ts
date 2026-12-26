// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { discPlans } from "@/domain/discPlans"
import { type DiscSettings, defaultSettings } from "@/domain/discPolicy"
import { isRecord } from "@/lib/backend/shared"
import { readStored, writeStored } from "@/lib/storage"

const key = "moongazer:discs:strategy"
function load(): DiscSettings {
  const raw = readStored(key)
  if (!raw) return defaultSettings
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !isRecord(parsed.agents) || !isRecord(parsed.draws))
      return defaultSettings
    const settings: DiscSettings = { agents: {}, draws: {} }
    for (const { agent } of discPlans) {
      const prefs = parsed.agents[agent]
      if (!isRecord(prefs)) continue
      const { lambda, damage, kMin } = prefs
      if (
        typeof lambda !== "number" ||
        !Number.isFinite(lambda) ||
        lambda < 0 ||
        typeof damage !== "number" ||
        !Number.isFinite(damage) ||
        damage <= 0
      )
        continue
      settings.agents[agent] = {
        lambda,
        damage,
        kMin: typeof kMin === "number" && kMin >= 0 && kMin <= 1 ? kMin : undefined,
      }
    }
    for (const [set, n] of Object.entries(parsed.draws)) {
      if (
        /^\d{5}$/.test(set) &&
        typeof n === "number" &&
        Number.isInteger(n) &&
        n >= 1 &&
        n <= 100000
      )
        settings.draws[set] = n
    }
    return settings
  } catch {
    return defaultSettings
  }
}

// Only manual preferences for catalog entries are stored. No inventory,
// identity, ownership, scores or computed recommendations enter storage.
export const useDiscStrategyStore = create<{
  settings: DiscSettings
  apply: (next: DiscSettings) => void
}>(set => ({
  settings: load(),
  apply(next) {
    writeStored(key, JSON.stringify(next))
    set({ settings: next })
  },
}))
