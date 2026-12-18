// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { EquipFilter, SlotKey } from "@/domain/good"
import { readStored, writeStored } from "@/lib/storage"

export const GEAR_VIEWS = ["team", "priority", "levelling", "value", "builds"] as const
/**
 * The gear page's tabs: every character's best pieces, the tiers they pick them by, the pieces
 * worth levelling, each piece by its value, and the builds characters are geared by.
 */
export type GearView = (typeof GEAR_VIEWS)[number]
export const LEVEL_FILTERS = ["all", "unlevelled", "levelled"] as const
/** Which pieces the value tab shows by whether they are at their highest level. */
export type LevelFilter = (typeof LEVEL_FILTERS)[number]

const VALUED_FOR_KEY = "moongazer:gear:valuedFor"
const FROM_OTHERS_KEY = "moongazer:gear:fromOthers"
const AS_LEVELLED_KEY = "moongazer:gear:asLevelled"

/** What the gear page shows and how its lists are filtered. */
type GearViewState = {
  view: GearView
  /** The character the builds tab shows, by key; null for the first. */
  character: string | null
  /** Whether a character may take pieces worn by those that pick after it. Kept between runs. */
  fromOthers: boolean
  /** Whether a piece below its highest level counts by what levelling is expected to give. Kept between runs. */
  expected: boolean
  /** The value tab's filters. null shows every slot, set or main stat. */
  slot: SlotKey | null
  set: string | null
  main: string | null
  levels: LevelFilter
  equip: EquipFilter
  /** Whether the value tab lists the least valued first, as the pieces to feed to others. */
  lowFirst: boolean
  /** The characters pieces are valued for, by key; empty for everyone. Kept between runs. */
  valuedFor: string[]
  setView: (view: GearView) => void
  /** Shows a character's builds. */
  showBuilds: (character: string) => void
  setFromOthers: (fromOthers: boolean) => void
  setExpected: (expected: boolean) => void
  setSlot: (slot: SlotKey | null) => void
  setSet: (set: string | null) => void
  setMain: (main: string | null) => void
  setLevels: (levels: LevelFilter) => void
  setEquip: (equip: EquipFilter) => void
  setLowFirst: (lowFirst: boolean) => void
  setValuedFor: (valuedFor: string[]) => void
  /** Puts the value tab's filters back; its order and the characters valued for stay. */
  reset: () => void
}

function storedKeys() {
  try {
    const keys: unknown = JSON.parse(readStored(VALUED_FOR_KEY) ?? "[]")
    return Array.isArray(keys) ? keys.filter(key => typeof key === "string") : []
  } catch {
    // Not a list: as with none picked.
    return []
  }
}

export const useGearViewStore = create<GearViewState>(update => ({
  view: "team",
  character: null,
  fromOthers: readStored(FROM_OTHERS_KEY) === "1",
  expected: readStored(AS_LEVELLED_KEY) !== "0",
  slot: null,
  set: null,
  main: null,
  levels: "all",
  equip: "all",
  lowFirst: false,
  valuedFor: storedKeys(),
  setView: view => update({ view }),
  showBuilds: character => update({ view: "builds", character }),
  setFromOthers: fromOthers => {
    writeStored(FROM_OTHERS_KEY, fromOthers ? "1" : "0")
    update({ fromOthers })
  },
  setExpected: expected => {
    writeStored(AS_LEVELLED_KEY, expected ? "1" : "0")
    update({ expected })
  },
  setSlot: slot => update({ slot }),
  setSet: set => update({ set }),
  setMain: main => update({ main }),
  setLevels: levels => update({ levels }),
  setEquip: equip => update({ equip }),
  setLowFirst: lowFirst => update({ lowFirst }),
  setValuedFor: valuedFor => {
    writeStored(VALUED_FOR_KEY, JSON.stringify(valuedFor))
    update({ valuedFor })
  },
  reset: () => update({ slot: null, set: null, main: null, levels: "all", equip: "all" }),
}))
