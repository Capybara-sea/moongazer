// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import {
  buildNeed,
  buildsOf,
  EMPTY_GEAR,
  parseGear,
  presetBuilds,
  TIER_COUNT,
  weightsOf,
  wornNeed,
} from "./gear"
import { type Artifact, SLOTS, type SlotKey } from "./good"

/** A piece whose crit rate is its score. */
function piece(setKey: string, slotKey: SlotKey, score: number, mainStatKey = "atk_"): Artifact {
  return {
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: "",
    lock: false,
    substats: [{ key: "critRate_", value: score }],
    unactivatedSubstats: [],
    astralMark: false,
    elixirCrafted: false,
  }
}

const full = (setKey: string, score: number) => SLOTS.map(slot => piece(setKey, slot, score))

describe("wornNeed", () => {
  it("keeps four pieces of a set, or two", () => {
    const worn = [...full("A", 1).slice(0, 4), piece("B", "circlet", 1)]
    expect(wornNeed(worn).sets).toEqual([{ key: "A", count: 4 }])
    const mixed = [...full("A", 1).slice(0, 2), ...full("B", 1).slice(2, 5)]
    expect(wornNeed(mixed).sets).toEqual([
      { key: "A", count: 2 },
      { key: "B", count: 2 },
    ])
  })
})

describe("builds", () => {
  const mains = { sands: ["atk_"], goblet: [], circlet: [] }

  it("has GGArtifact's builds of four pieces for a character, and none for an unknown key", () => {
    const presets = presetBuilds("HuTao")
    expect(presets.length).toBeGreaterThan(0)
    expect(new Set(presets.map(preset => preset.id)).size).toBe(presets.length)
    expect(presets[0] && buildNeed(presets[0]).sets).toEqual([
      { key: presets[0]?.sets[0], count: 4 },
    ])
    expect(presetBuilds("toString")).toEqual([])
  })

  it("lets the player's list take the presets' place, even when empty", () => {
    const own = [{ id: "mine", name: "Mine", sets: [], mains }]
    expect(buildsOf(EMPTY_GEAR, "HuTao")).toEqual(presetBuilds("HuTao"))
    expect(buildsOf({ ...EMPTY_GEAR, builds: { HuTao: own } }, "HuTao")).toBe(own)
    expect(buildsOf({ ...EMPTY_GEAR, builds: { HuTao: [] } }, "HuTao")).toEqual([])
  })

  it("asks for four of one set, two and two of two, or nothing", () => {
    const build = (sets: string[]) => buildNeed({ id: "x", name: "", sets, mains })
    expect(build([])).toEqual({ sets: [], mains })
    expect(build(["A"]).sets).toEqual([{ key: "A", count: 4 }])
    expect(build(["A", "A"]).sets).toEqual([{ key: "A", count: 4 }])
    expect(build(["A", "B"]).sets).toEqual([
      { key: "A", count: 2 },
      { key: "B", count: 2 },
    ])
  })
})

describe("parseGear", () => {
  it("reads what was saved", () => {
    const saved = {
      version: 1,
      builds: {
        HuTao: [{ id: "a", name: "Burst", sets: ["A", "B"], mains: { sands: ["hp_"] } }],
      },
      picked: { HuTao: "a" },
      weights: { HuTao: { hp: 80, cpct: 100 } },
      tiers: [["HuTao"], [], ["Furina"]],
      kept: ["Furina"],
    }
    const gear = parseGear(saved)
    expect(gear.builds.HuTao).toEqual([
      {
        id: "a",
        name: "Burst",
        sets: ["A", "B"],
        mains: { sands: ["hp_"], goblet: [], circlet: [] },
      },
    ])
    expect(gear.picked).toEqual({ HuTao: "a" })
    expect(weightsOf(gear, "HuTao")).toEqual({ hp: 80, cpct: 100 })
    expect(weightsOf(gear, "Furina")).toBeUndefined()
    expect(gear.tiers).toEqual([["HuTao"], [], ["Furina"]])
    expect(gear.kept).toEqual(["Furina"])
  })

  it("drops what is malformed and keeps the rest", () => {
    const gear = parseGear({
      builds: {
        HuTao: [{ name: "no id" }, { id: "b", sets: ["A", 3, "B", "C"], mains: "none" }],
        Furina: "not a list",
      },
      picked: { HuTao: 7 },
      weights: { HuTao: { hp: 250, cpct: -5, atk: "9", nonsense: 50 }, Furina: 3 },
      // A character named twice stays in the first tier that names it.
      tiers: [["HuTao", 4], "not a list", ["HuTao", "Furina"]],
      kept: null,
    })
    expect(gear.builds).toEqual({
      HuTao: [
        { id: "b", name: "", sets: ["A", "B"], mains: { sands: [], goblet: [], circlet: [] } },
      ],
    })
    expect(gear.picked).toEqual({})
    expect(gear.weights).toEqual({ HuTao: { hp: 100 } })
    expect(gear.tiers).toEqual([["HuTao"], [], ["Furina"]])
    expect(parseGear({ tiers: Array.from({ length: 9 }, () => []) }).tiers).toHaveLength(TIER_COUNT)
    expect(gear.kept).toEqual([])
    expect(parseGear(null)).toBe(EMPTY_GEAR)
    expect(parseGear([])).toBe(EMPTY_GEAR)
  })
})
