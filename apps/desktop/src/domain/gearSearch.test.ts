// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { pieceScorer } from "./artifactMark"
import { ANY, CURRENT, type GearBuild, type GearNeed, NO_NEED } from "./gear"
import { bestGear, type Geared, gearFor, suggestGear } from "./gearSearch"
import { type Artifact, type Character, SLOTS, type SlotKey, type Substat } from "./good"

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

const scoreOf = (artifact: Artifact) => artifact.substats[0]?.value ?? 0
const full = (setKey: string, score: number) => SLOTS.map(slot => piece(setKey, slot, score))
const total = (picks: readonly { score: number }[] | undefined) =>
  picks?.reduce((sum, pick) => sum + pick.score, 0)

describe("bestGear", () => {
  it("takes the best piece of each slot when no set is needed", () => {
    const picks = bestGear(
      [...full("A", 10), ...full("B", 20), piece("C", "sands", 30)],
      NO_NEED,
      scoreOf,
    )
    expect(picks?.map(pick => pick.artifact.setKey)).toEqual(["B", "B", "C", "B", "B"])
    expect(total(picks)).toBe(110)
  })

  it("gives the off piece to the slot that gains the most from it", () => {
    const pieces = [...full("A", 10), piece("B", "flower", 12), piece("B", "goblet", 25)]
    const picks = bestGear(pieces, { sets: [{ key: "A", count: 4 }], mains: {} }, scoreOf)
    expect(picks?.map(pick => pick.artifact.setKey)).toEqual(["A", "A", "A", "B", "A"])
    expect(total(picks)).toBe(65)
  })

  it("keeps two sets of two", () => {
    const pieces = [...full("A", 10), ...full("B", 9), ...full("C", 30)]
    const need = {
      sets: [
        { key: "A", count: 2 },
        { key: "B", count: 2 },
      ],
      mains: {},
    }
    const picks = bestGear(pieces, need, scoreOf)
    expect(picks?.map(pick => pick.artifact.setKey).sort()).toEqual(["A", "A", "B", "B", "C"])
    expect(total(picks)).toBe(68)
  })

  it("has no answer when the set has too few pieces", () => {
    const pieces = [...full("A", 10).slice(0, 3), ...full("B", 20)]
    expect(bestGear(pieces, { sets: [{ key: "A", count: 4 }], mains: {} }, scoreOf)).toBeUndefined()
  })

  it("keeps to the main stats a slot may have", () => {
    const pieces = [
      ...full("A", 10),
      piece("A", "sands", 50, "def_"),
      piece("A", "sands", 5, "enerRech_"),
    ]
    const picks = bestGear(pieces, { sets: [], mains: { sands: ["enerRech_"] } }, scoreOf)
    expect(picks?.[2]?.artifact.mainStatKey).toBe("enerRech_")
    expect(total(picks)).toBe(45)
  })

  it("takes another main stat for a slot with none of those asked for", () => {
    const pieces = [...full("A", 10), piece("A", "goblet", 30, "hp_")]
    const picks = bestGear(pieces, { sets: [], mains: { goblet: ["pyro_dmg_"] } }, scoreOf)
    expect(picks).toHaveLength(5)
    expect(picks?.[3]?.score).toBe(30)
  })

  it("lets a held piece stay whatever its main stat", () => {
    const held = piece("A", "sands", 50, "def_")
    const pieces = [...full("A", 10), held, piece("A", "sands", 5, "enerRech_")]
    const need = { sets: [], mains: { sands: ["enerRech_"] } }
    expect(bestGear(pieces, need, scoreOf, [held])?.[2]?.artifact).toBe(held)
    expect(bestGear(pieces, need, scoreOf)?.[2]?.artifact.mainStatKey).toBe("enerRech_")
  })

  it("leaves a slot with no piece empty and keeps the first of equal pieces", () => {
    const first = piece("A", "flower", 10)
    const picks = bestGear([first, piece("B", "flower", 10)], NO_NEED, scoreOf)
    expect(picks).toHaveLength(1)
    expect(picks?.[0]?.artifact).toBe(first)
  })
})

const hero = (key: string): Character => ({
  key,
  level: 90,
  ascension: 6,
  constellation: 0,
  talent: { auto: 1, skill: 1, burst: 1 },
})
const MAINS = {
  flower: "hp",
  plume: "atk",
  sands: "atk_",
  goblet: "pyro_dmg_",
  circlet: "critRate_",
}
/** Five pieces of a set with the same substats, worn by `location`. */
const five = (setKey: string, substats: Substat[], location = ""): Artifact[] =>
  SLOTS.map(slot => ({ ...piece(setKey, slot, 0, MAINS[slot]), substats, location }))
const at = (list: Artifact[], index: number) => {
  const found = list[index]
  if (!found) throw new Error("no such piece")
  return found
}
const LOW = [{ key: "critRate_", value: 5 }]
const MID = [{ key: "critRate_", value: 8 }]
const CRIT = [
  { key: "critRate_", value: 10 },
  { key: "critDMG_", value: 20 },
]
const want = (worn: Artifact[], others: Artifact[]) => ({
  character: hero("Arlecchino"),
  weapon: undefined,
  worn,
  pool: [...worn, ...others],
  expected: false,
})

describe("suggestGear", () => {
  const ask = (worn: Artifact[], others: Artifact[], need: GearNeed = NO_NEED) =>
    suggestGear(want(worn, others), need)

  it("keeps what is worn when nothing scores higher", () => {
    const worn = five("GladiatorsFinale", CRIT, "Arlecchino")
    const result = ask(worn, five("NoblesseOblige", [{ key: "critRate_", value: 9 }]))
    expect(result?.picks?.map(pick => pick.artifact)).toEqual(worn)
    expect(total(result?.picks)).toBeCloseTo(total(result?.worn) ?? -1)
  })

  it("scores the pieces suggested as the character would wearing them", () => {
    const worn = five("GladiatorsFinale", [{ key: "critRate_", value: 5 }], "Arlecchino")
    const result = ask(worn, five("NoblesseOblige", CRIT))
    const picked = result?.picks?.map(pick => pick.artifact) ?? []
    const scorer = pieceScorer(hero("Arlecchino"), undefined, picked)
    expect(picked.map(artifact => artifact.setKey)).toEqual(SLOTS.map(() => "NoblesseOblige"))
    expect(result?.picks?.map(pick => pick.score)).toEqual(picked.map(a => scorer?.score(a)))
  })

  it("does not suggest pieces that only the set worn now makes count", () => {
    // Four pieces of Emblem make Energy Recharge count for more: without them it counts for less.
    const recharge = (value: number) => [...CRIT, { key: "enerRech_", value }]
    const worn = five("EmblemOfSeveredFate", recharge(20), "Arlecchino")
    const others = five("NoblesseOblige", recharge(22))
    const now = pieceScorer(hero("Arlecchino"), undefined, worn)
    expect(now?.score(at(others, 0))).toBeGreaterThan(now?.score(at(worn, 0)) ?? 0)
    expect(ask(worn, others)?.picks?.map(pick => pick.artifact)).toEqual(worn)
  })

  it("completes a set with other main stats when those asked for are too few", () => {
    const gladiator = five("GladiatorsFinale", CRIT, "Arlecchino")
    const noblesse = five("NoblesseOblige", CRIT)
    const flower = { ...at(noblesse, 0), location: "Arlecchino" }
    const sands = { ...at(noblesse, 2), mainStatKey: "enerRech_" }
    const need = { sets: [{ key: "GladiatorsFinale", count: 4 }], mains: { sands: ["enerRech_"] } }
    const result = ask([flower, ...gladiator.slice(1)], [sands], need)
    expect(result?.picks?.map(pick => pick.artifact.setKey)).toEqual([
      "NoblesseOblige",
      ...SLOTS.slice(1).map(() => "GladiatorsFinale"),
    ])
  })

  it("swaps a leveled piece for a better unleveled one only when levelling is counted", () => {
    // Three rolls of crit in the leveled piece, two in the other with five still to come.
    const worn = five("GladiatorsFinale", CRIT, "Arlecchino").map(each => ({ ...each, level: 20 }))
    const start = [
      { key: "critRate_", value: 3.9 },
      { key: "critDMG_", value: 7.8 },
      { key: "atk_", value: 5.8 },
      { key: "eleMas", value: 23 },
    ]
    const fresh = { ...at(five("GladiatorsFinale", start), 0), level: 0 }
    const flower = (expected: boolean) =>
      suggestGear({ ...want(worn, [fresh]), expected }, NO_NEED)?.picks?.[0]?.artifact
    expect(flower(false)).toBe(worn[0])
    expect(flower(true)).toBe(fresh)
  })

  it("puts an unleveled piece in an empty slot", () => {
    const worn = five("GladiatorsFinale", LOW, "Arlecchino").slice(1)
    const fresh = { ...at(five("GladiatorsFinale", CRIT), 0), level: 0 }
    expect(ask(worn, [fresh])?.picks?.[0]?.artifact).toBe(fresh)
  })

  it("has no suggestion for a character without a score", () => {
    const pool = five("NoblesseOblige", CRIT)
    const wanted = { character: hero("Manekin"), weapon: undefined, worn: [], pool, expected: true }
    expect(suggestGear(wanted, NO_NEED)).toBeUndefined()
  })
})

describe("gearFor", () => {
  const build = (id: string, sets: string[], sands: string[] = []): GearBuild => ({
    id,
    name: "",
    sets,
    mains: { sands, goblet: [], circlet: [] },
  })
  /** How many pieces of each set were picked. */
  const sets = (geared: Geared | undefined) => {
    const counts: Record<string, number> = {}
    for (const { artifact } of geared?.picks ?? []) {
      counts[artifact.setKey] = (counts[artifact.setKey] ?? 0) + 1
    }
    return counts
  }
  const builds = [build("g", ["GladiatorsFinale"]), build("b", ["BloodstainedChivalry"])]
  const others = [...five("NoblesseOblige", CRIT), ...five("BloodstainedChivalry", MID)]

  it("gears by what the player picked", () => {
    const wanted = want(five("GladiatorsFinale", LOW, "Arlecchino"), others)
    const any = gearFor(wanted, builds, ANY)
    expect(any?.by).toBe(ANY)
    expect(sets(any)).toEqual({ NoblesseOblige: 5 })
    const picked = gearFor(wanted, builds, "b")
    expect(picked?.by).toBe("b")
    expect(sets(picked)).toEqual({ BloodstainedChivalry: 4, NoblesseOblige: 1 })
    const current = gearFor(wanted, builds, CURRENT)
    expect(current?.by).toBe(CURRENT)
    expect(sets(current)).toEqual({ GladiatorsFinale: 4, NoblesseOblige: 1 })
  })

  it("keeps to a build the worn pieces already make up", () => {
    const geared = gearFor(
      want(five("GladiatorsFinale", LOW, "Arlecchino"), others),
      builds,
      undefined,
    )
    expect(geared?.by).toBe("g")
    expect(geared?.short).toBe(false)
    expect(sets(geared)).toEqual({ GladiatorsFinale: 4, NoblesseOblige: 1 })
  })

  it("keeps the sets worn when no build names them", () => {
    const wanted = want(five("GladiatorsFinale", LOW, "Arlecchino"), others)
    const geared = gearFor(wanted, [build("b", ["BloodstainedChivalry"])], undefined)
    expect(geared?.by).toBe(CURRENT)
    expect(sets(geared)).toEqual({ GladiatorsFinale: 4, NoblesseOblige: 1 })
  })

  it("takes the build that scores the highest when the worn pieces make up no set", () => {
    const pool = [...five("GladiatorsFinale", LOW), ...five("BloodstainedChivalry", MID)]
    const geared = gearFor(want([], pool), builds, undefined)
    expect(geared?.by).toBe("b")
    expect(sets(geared)).toEqual({ BloodstainedChivalry: 5 })
  })

  it("gears by any pieces when no build can be met, and says so", () => {
    const pool = five("NoblesseOblige", CRIT)
    const geared = gearFor(want([], pool), [build("t", ["ThunderingFury"])], undefined)
    expect(geared?.by).toBe(ANY)
    expect(geared?.short).toBe(true)
    expect(sets(geared)).toEqual({ NoblesseOblige: 5 })
    expect(gearFor(want([], pool), [], undefined)?.short).toBe(false)
    // A build the player picked that cannot be met is no different.
    const asked = gearFor(want([], pool), [build("t", ["ThunderingFury"])], "t")
    expect(asked?.by).toBe(ANY)
    expect(asked?.short).toBe(true)
    expect(gearFor(want([], pool), [], CURRENT)?.short).toBe(false)
  })

  it("leaves a build's main stats aside for a piece worn, unless the build was picked", () => {
    const worn = five("GladiatorsFinale", CRIT, "Arlecchino")
    // Energy Recharge counts for less than ATK, so the sands asked for scores lower.
    const spare = { ...at(five("GladiatorsFinale", CRIT), 2), mainStatKey: "enerRech_" }
    const own = [build("g", ["GladiatorsFinale"], ["enerRech_"])]
    const auto = gearFor(want(worn, [spare]), own, undefined)
    expect(auto?.picks?.map(pick => pick.artifact)).toEqual(worn)
    expect(gearFor(want(worn, [spare]), own, "g")?.picks?.[2]?.artifact).toBe(spare)
  })
})
