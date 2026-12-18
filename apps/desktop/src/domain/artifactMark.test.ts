// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { artifactMarks, gradeOf, markRules, weightKey } from "./artifactMark"
import type { Artifact, Character, Substat, Weapon } from "./good"

function piece(slotKey: Artifact["slotKey"], mainStatKey: string, substats: Substat[]): Artifact {
  return {
    setKey: "CrimsonWitchOfFlames",
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: "HuTao",
    lock: false,
    substats,
    unactivatedSubstats: [],
    astralMark: false,
    elixirCrafted: false,
  }
}

function weapon(key: string, refinement = 1): Weapon {
  return { key, level: 90, ascension: 6, refinement, location: "HuTao", lock: false }
}

function hero(key: string, constellation = 0): Character {
  return { key, level: 90, ascension: 6, constellation, talent: { auto: 1, skill: 1, burst: 1 } }
}

const ROLL = 3.885

describe("artifactMarks", () => {
  it("scores the best flower a character can roll 66", () => {
    // Hu Tao's four most valued substats on a flower: crit rate six times, the rest once.
    const flower = piece("flower", "hp", [
      { key: "critRate_", value: ROLL * 6 },
      { key: "critDMG_", value: ROLL * 2 },
      { key: "hp_", value: ROLL * 1.5 },
      { key: "eleMas", value: ROLL * 6 },
    ])
    const marks = artifactMarks(hero("HuTao"), undefined, [flower])
    expect(marks?.pieces[0]?.score).toBeCloseTo(66)
    expect(marks?.pieces[0]?.substats[0]?.rolls).toBeCloseTo(6 / 0.85)
  })

  it("halves a goblet of another element and gives its main stat nothing", () => {
    const substats = [{ key: "critRate_", value: ROLL * 3 }]
    const own = artifactMarks(hero("HuTao"), undefined, [piece("goblet", "pyro_dmg_", substats)])
    const other = artifactMarks(hero("HuTao"), undefined, [piece("goblet", "hydro_dmg_", substats)])
    expect(other?.pieces[0]?.mainFits).toBe(false)
    expect(own?.pieces[0]?.mainFits).toBe(true)
    expect(other?.pieces[0]?.score ?? 0).toBeLessThan((own?.pieces[0]?.score ?? 0) / 2)
  })

  it("says when a character has no weights of its own", () => {
    expect(markRules(hero("HuTao"), undefined, []).generic).toBe(false)
    const rules = markRules(hero("NoSuchFakeHero"), undefined, [])
    expect(rules.generic).toBe(true)
    expect(rules.weights).toMatchObject({ atk: 75, cpct: 100, cdmg: 100 })
  })

  it("does not score the Manekins", () => {
    expect(artifactMarks(hero("Manekin"), undefined, [])).toBeUndefined()
  })
})

describe("markRules", () => {
  it("raises crit rate to 100 with a Favonius weapon", () => {
    const rules = markRules(hero("Zhongli"), weapon("FavoniusLance"), [])
    expect(rules.weights.cpct).toBe(100)
    expect(rules.applied).toEqual([{ weapon: "FavoniusLance" }])
  })

  it("adds HP for Primordial Jade Cutter by refinement, when ATK counts", () => {
    expect(markRules(hero("Keqing"), weapon("PrimordialJadeCutter", 1), []).weights.hp).toBe(15)
    expect(markRules(hero("Keqing"), weapon("PrimordialJadeCutter", 5), []).weights.hp).toBe(30)
  })

  it("raises Energy Recharge to the top weight with four Emblem pieces", () => {
    const emblem = { ...piece("flower", "hp", []), setKey: "EmblemOfSeveredFate" }
    const rules = markRules(hero("Keqing"), undefined, [emblem, emblem, emblem, emblem])
    expect(rules.weights.recharge).toBe(75)
    expect(rules.applied).toEqual([{ set: "EmblemOfSeveredFate" }])
  })
})

describe("the rules for particular characters", () => {
  it("scores a support for damage once its crit stats add up", () => {
    const crit = [{ key: "critDMG_", value: 190 }]
    expect(markRules(hero("Bennett"), undefined, []).weights.cpct).toBeUndefined()
    const rules = markRules(hero("Bennett"), undefined, [piece("flower", "hp", crit)])
    expect(rules.weights).toMatchObject({ atk: 100, cpct: 100, cdmg: 100, recharge: 75 })
    expect(rules.applied).toEqual(["crit"])
  })

  it("lowers Energy Recharge by constellation, and adds the weapon's rule after", () => {
    const rules = markRules(hero("Yelan", 1), weapon("AquaSimulacra"), [])
    expect(rules.weights).toMatchObject({ recharge: 55, hp: 100 })
    expect(rules.applied).toEqual(["constellation", { weapon: "AquaSimulacra" }])
  })

  it("weighs the Traveler by element, without the rules for weapons", () => {
    const rules = markRules(hero("TravelerElectro"), weapon("EngulfingLightning"), [])
    expect(rules.weights.recharge).toBe(75)
    expect(rules.applied).toEqual([])
  })

  it("counts a goblet of any element for Varka", () => {
    const score = (main: string) =>
      artifactMarks(hero("Varka"), undefined, [piece("goblet", main, [])])?.total
    expect(score("pyro_dmg_")).toBeGreaterThan(0)
    expect(score("pyro_dmg_")).toBe(score("anemo_dmg_"))
  })
})

describe("gradeOf", () => {
  it("grades by miao-plugin's bounds", () => {
    expect(gradeOf(6.9)).toBe("D")
    expect(gradeOf(42)).toBe("SSS")
    expect(gradeOf(55.9)).toBe("ACE")
    expect(gradeOf(60)).toBe("MAX")
  })
})

describe("the player's own weights", () => {
  it("take the place of every rule", () => {
    const own = { hp: 100, cpct: 50 }
    const lance = weapon("FavoniusLance")
    expect(markRules(hero("Zhongli"), lance, []).applied).toHaveLength(1)
    const rules = markRules(hero("Zhongli"), lance, [], own)
    expect(rules).toEqual({ weights: own, applied: [], generic: false, custom: true })
  })

  it("score the pieces by what the player values", () => {
    const flower = piece("flower", "hp", [{ key: "def_", value: ROLL * 6 }])
    expect(artifactMarks(hero("HuTao"), undefined, [flower])?.total).toBe(0)
    expect(artifactMarks(hero("HuTao"), undefined, [flower], { def: 100 })?.total).toBeGreaterThan(
      0,
    )
  })

  it("name a weight by the stat it stands for", () => {
    expect(weightKey("cpct", "HuTao")).toBe("critRate_")
    expect(weightKey("dmg", "HuTao")).toBe("pyro_dmg_")
  })
})
