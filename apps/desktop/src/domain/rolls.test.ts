// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Artifact } from "./good"
import { exactSubstats, rollHistory } from "./rolls"

const substats = [
  { key: "critRate_", value: 17.5 },
  { key: "critDMG_", value: 7.8 },
  { key: "hp", value: 299 },
  { key: "def_", value: 5.8 },
]

describe("rollHistory", () => {
  it("gives each substat's rolls with their tier, level and value", () => {
    const history = rollHistory({ substats, level: 20, rarity: 5, rolls: "041424340403040401" })
    expect(history?.map(list => list.length)).toEqual([6, 1, 1, 1])
    expect(history?.[0]?.map(roll => roll.level)).toEqual([0, 4, 8, 12, 16, 20])
    expect(history?.[0]?.map(roll => roll.tier)).toEqual([4, 4, 3, 4, 4, 1])
    expect(history?.[1]?.[0]?.value).toBeCloseTo(7.77)
    expect(history?.[0]?.[5]?.value).toBeCloseTo(3.89 * 0.7)
  })

  it("scales the values of lower rarities", () => {
    const history = rollHistory({ substats, level: 0, rarity: 4, rolls: "04" })
    expect(history?.[0]?.[0]?.value).toBeCloseTo(3.89 * 0.8)
  })

  it("gives nothing for a missing or broken record", () => {
    expect(rollHistory({ substats, level: 20, rarity: 5 })).toBeUndefined()
    expect(rollHistory({ substats, level: 20, rarity: 5, rolls: "041" })).toBeUndefined()
    expect(rollHistory({ substats, level: 20, rarity: 5, rolls: "05" })).toBeUndefined()
    expect(rollHistory({ substats, level: 20, rarity: 5, rolls: "94" })).toBeUndefined()
  })
})

describe("exactSubstats", () => {
  const piece = (value: number, rolls?: string): Artifact => ({
    setKey: "FakeSet",
    slotKey: "flower",
    level: 0,
    rarity: 5,
    mainStatKey: "hp",
    location: "",
    lock: false,
    substats: [{ key: "critRate_", value }],
    unactivatedSubstats: [],
    rolls,
    astralMark: false,
    elixirCrafted: false,
  })

  it("keeps the exported total without a record, or with one that does not come to it", () => {
    expect(exactSubstats(piece(8.2, "010101"))[0]?.value).toBeCloseTo(8.16)
    expect(exactSubstats(piece(8.2))[0]?.value).toBe(8.2)
    expect(exactSubstats(piece(9.9, "010101"))[0]?.value).toBe(9.9)
  })
})
