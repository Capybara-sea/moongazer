// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { builds as data } from "./gameBuilds"
import {
  buildNeed,
  buildsOf,
  EMPTY_GEAR,
  goalOf,
  type Limits,
  type Preset,
  parseGear,
  presetBuilds,
  presetRole,
  rangesOf,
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

  it("has default builds of four pieces for a character, and none for an unknown key", () => {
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

describe("goalOf", () => {
  const citlali = { key: "Citlali", constellation: 0 }
  const NONE = { sands: [], goblet: [], circlet: [] }
  const melt = {
    id: "mg-Citlali-ScrollOfTheHeroOfCinderCity-damage",
    name: "",
    sets: ["ScrollOfTheHeroOfCinderCity"],
    mains: NONE,
  }

  it("follows the default build it was made from, or the first with the same set", () => {
    const own = goalOf(citlali, melt)
    expect(own).toMatchObject({ purpose: "damage", erFloor: 130, fallback: own.entry })
    expect(goalOf(citlali, { ...melt, id: "mine" })).toMatchObject({
      purpose: "support",
      entry: "weights",
      erFloor: 150,
    })
    // Another set is another way to play: nothing is known of it.
    expect(goalOf(citlali, { ...melt, sets: ["Berserker"] })).toEqual({})
    expect(goalOf(citlali, undefined)).toEqual({})
  })

  it("lets the player's choices take the defaults' place", () => {
    const goal = (limits: Limits) => goalOf(citlali, { ...melt, limits })
    expect(goalOf(citlali, { ...melt, entry: "x" }).entry).toBe("x")
    // A range of another stat, or the most Energy Recharge, leaves the default's least of it.
    const limits = { critRate_: { max: 70 }, enerRech_: { max: 220 } }
    expect(goal(limits)).toMatchObject({ limits, erFloor: 130 })
    expect(rangesOf(goal(limits))).toEqual({
      critRate_: { max: 70 },
      enerRech_: { min: 130, max: 220 },
    })
    // One entered, none, or a most below it takes its place.
    for (const enerRech_ of [{ min: 120 }, { min: null }, { max: 110 }]) {
      expect(goal({ enerRech_ }).erFloor).toBeUndefined()
      expect(rangesOf(goal({ enerRech_ }))).toEqual({ enerRech_ })
    }
  })

  it("asks for the Energy Recharge the constellation needs", () => {
    const floor = (key: string, constellation: number, limits?: Limits) => {
      const [build] = presetBuilds(key)
      const goal = goalOf({ key, constellation }, build && { ...build, limits })
      return [goal.erFloor, goal.floorFrom]
    }
    const first = (key: string) => {
      const presets: Record<string, Preset[]> = data.gearPresets
      const preset = presets[key]?.[0]
      const [step] = preset?.erFloorAt ?? []
      if (!preset || !step) throw new Error(`nothing for ${key}`)
      return { usual: preset.erFloor, step }
    }
    const { usual, step } = first("Furina")
    const from = step.constellation
    expect(step.erFloor).toBeLessThan(usual ?? 0)
    expect(floor("Furina", from - 1)).toEqual([usual, undefined])
    expect(floor("Furina", from)).toEqual([step.erFloor, from])
    expect(floor("Furina", 6)).toEqual([step.erFloor, from])
    // One without an amount asks for none from there on.
    const durin = first("Durin")
    expect(durin.step.erFloor).toBeUndefined()
    expect(floor("Durin", durin.step.constellation - 1)[0]).toBe(durin.usual)
    expect(floor("Durin", durin.step.constellation)).toEqual([undefined, undefined])
    // The player's own takes its place at any constellation.
    expect(floor("Furina", from, { enerRech_: { min: 200 } })).toEqual([undefined, undefined])
  })

  it("tells two default builds with one set apart", () => {
    const roles = presetBuilds("Citlali").map(presetRole)
    expect(roles.filter(Boolean).sort()).toEqual(["damage", "support"])
    expect(presetRole({ ...melt, sets: ["Berserker"] })).toBeUndefined()
  })
})

describe("parseGear", () => {
  it("keeps what a build goes by, and drops what cannot be", () => {
    const build = (more: object) => ({ id: "a", name: "", sets: [], mains: {}, ...more })
    const read = (more: object) => parseGear({ builds: { HuTao: [build(more)] } }).builds.HuTao?.[0]
    const plain = { id: "a", name: "", sets: [], mains: { sands: [], goblet: [], circlet: [] } }
    // Builds saved before there was a choice follow the defaults.
    expect(read({})).toEqual(plain)
    const chosen = {
      entry: "x",
      limits: { critRate_: { max: 80 }, enerRech_: { min: null }, hp: { min: 20000, max: 30000 } },
    }
    expect(read(chosen)).toEqual({ ...plain, ...chosen })
    expect(read({ entry: 5, limits: "none" })).toEqual(plain)
    const broken = {
      critRate_: { min: 101, max: 70 },
      eleMas: { min: "200" },
      hp: 5,
      luck: { min: 1 },
      def: { min: 900, max: 800 },
    }
    expect(read({ entry: "", limits: broken })?.limits).toEqual({
      critRate_: { max: 70 },
      eleMas: {},
    })
  })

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

  it("reads the parties, without what is malformed", () => {
    const melt = { id: "a", name: "Melt", members: ["HuTao", "Furina"], main: "HuTao" }
    const read = (parties: unknown) => parseGear({ parties }).parties
    expect(read([{ ...melt, builds: { HuTao: "any" } }])).toEqual([
      { ...melt, builds: { HuTao: "any" } },
    ])
    expect(read(undefined)).toEqual([])
    expect(
      read([
        "broken",
        { ...melt, id: 5 },
        { id: "empty", members: [] },
        { id: "b", members: ["TravelerGeo", 3, "TravelerAnemo", "A", "B", "C", "D"], main: "D" },
        // The first of two with an id is it.
        { ...melt, id: "b" },
        { id: "c", name: 7, members: ["HuTao"], main: "Furina", builds: { HuTao: 4, Furina: "x" } },
      ]),
    ).toEqual([
      { id: "b", name: "", members: ["TravelerGeo", "A", "B", "C"], builds: {} },
      { id: "c", name: "", members: ["HuTao"], builds: { Furina: "x" } },
    ])
  })
})
