// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Artifact, SlotKey } from "@/domain/good"
import { defaultProfile, type Profile } from "@/domain/loadouts/profiles"

const mains: Record<SlotKey, string> = {
  flower: "hp",
  plume: "atk",
  sands: "atk_",
  goblet: "cryo_dmg_",
  circlet: "critRate_",
}
export function piece(slotKey: SlotKey = "flower", setKey = "A", crit = 7.77): Artifact {
  return {
    slotKey,
    setKey,
    mainStatKey: mains[slotKey],
    rarity: 5,
    level: 20,
    location: "",
    lock: false,
    astralMark: false,
    elixirCrafted: false,
    substats: [{ key: "critDMG_", value: crit }],
    unactivatedSubstats: [],
  }
}
export const flower: Artifact = {
  ...piece(),
  rolls: "031424340303142434",
  substats: [
    { key: "critRate_", value: 10.5 },
    { key: "critDMG_", value: 15.54 },
    { key: "atk_", value: 11.66 },
    { key: "eleMas", value: 46.62 },
  ],
}
export const profile: Profile = {
  ...defaultProfile("Test"),
  sets: ["A"],
  weights: { critRate_: 100, critDMG_: 100, atk_: 70 },
  mains: { sands: "atk_", goblet: "cryo_dmg_", circlet: "critRate_" },
}
