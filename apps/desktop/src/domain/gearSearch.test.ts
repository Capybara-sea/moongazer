// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import {
  ANY,
  BY_WEIGHTS,
  CURRENT,
  type GearBuild,
  type GearGoal,
  type GearNeed,
  goalOf,
  NO_NEED,
  presetBuilds,
} from "./gear"
import { better, type Judge, judgeOf, LENGTH, plus, type Sets, type Sum } from "./gearJudge"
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

/** Judges by the pieces' CRIT Rate alone. */
const judge: Pick<Judge, "sumOf" | "start" | "value" | "short"> = {
  sumOf: artifact => {
    const sum = new Float64Array(LENGTH)
    sum[0] = artifact.substats[0]?.value ?? 0
    return sum
  },
  start: () => new Float64Array(LENGTH),
  value: sum => sum[0] ?? 0,
  short: () => 0,
}
const full = (setKey: string, score: number) => SLOTS.map(slot => piece(setKey, slot, score))
const total = (picks: readonly Artifact[] | undefined) =>
  picks?.reduce((sum, { substats }) => sum + (substats[0]?.value ?? 0), 0)

describe("bestGear", () => {
  it("takes the best piece of each slot when no set is needed", () => {
    const picks = bestGear(
      judge,
      [...full("A", 10), ...full("B", 20), piece("C", "sands", 30)],
      NO_NEED,
    )
    expect(picks?.map(pick => pick.setKey)).toEqual(["B", "B", "C", "B", "B"])
    expect(total(picks)).toBe(110)
  })

  it("gives the off piece to the slot that gains the most from it", () => {
    const pieces = [...full("A", 10), piece("B", "flower", 12), piece("B", "goblet", 25)]
    const picks = bestGear(judge, pieces, { sets: [{ key: "A", count: 4 }], mains: {} })
    expect(picks?.map(pick => pick.setKey)).toEqual(["A", "A", "A", "B", "A"])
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
    const picks = bestGear(judge, pieces, need)
    expect(picks?.map(pick => pick.setKey).sort()).toEqual(["A", "A", "B", "B", "C"])
    expect(total(picks)).toBe(68)
  })

  it("has no answer when the set has too few pieces", () => {
    const pieces = [...full("A", 10).slice(0, 3), ...full("B", 20)]
    expect(bestGear(judge, pieces, { sets: [{ key: "A", count: 4 }], mains: {} })).toBeUndefined()
  })

  it("keeps to the main stats a slot may have", () => {
    const pieces = [
      ...full("A", 10),
      piece("A", "sands", 50, "def_"),
      piece("A", "sands", 5, "enerRech_"),
    ]
    const picks = bestGear(judge, pieces, { sets: [], mains: { sands: ["enerRech_"] } })
    expect(picks?.[2]?.mainStatKey).toBe("enerRech_")
    expect(total(picks)).toBe(45)
  })

  it("takes another main stat for a slot with none of those asked for", () => {
    const pieces = [...full("A", 10), piece("A", "goblet", 30, "hp_")]
    const picks = bestGear(judge, pieces, { sets: [], mains: { goblet: ["pyro_dmg_"] } })
    expect(picks).toHaveLength(5)
    expect(picks?.[3]?.substats[0]?.value).toBe(30)
  })

  it("lets a held piece stay whatever its main stat", () => {
    const held = piece("A", "sands", 50, "def_")
    const pieces = [...full("A", 10), held, piece("A", "sands", 5, "enerRech_")]
    const need = { sets: [], mains: { sands: ["enerRech_"] } }
    expect(bestGear(judge, pieces, need, [held])?.[2]).toBe(held)
    expect(bestGear(judge, pieces, need)?.[2]?.mainStatKey).toBe("enerRech_")
  })

  it("leaves a slot with no piece empty and keeps the first of equal pieces", () => {
    const first = piece("A", "flower", 10)
    const picks = bestGear(judge, [first, piece("B", "flower", 10)], NO_NEED)
    expect(picks).toHaveLength(1)
    expect(picks?.[0]).toBe(first)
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
  const ask = (worn: Artifact[], others: Artifact[], need = NO_NEED, goal: GearGoal = {}) =>
    suggestGear(want(worn, others), need, goal)

  it("keeps what is worn when nothing does better", () => {
    const worn = five("GladiatorsFinale", CRIT, "Arlecchino")
    const result = ask(worn, five("NoblesseOblige", [{ key: "critRate_", value: 9 }]))
    expect(result?.picks).toEqual(worn)
    expect(result?.next).toEqual(result?.now)
  })

  it("completes a set with other main stats when those asked for are too few", () => {
    const gladiator = five("GladiatorsFinale", CRIT, "Arlecchino")
    const noblesse = five("NoblesseOblige", CRIT)
    const flower = { ...at(noblesse, 0), location: "Arlecchino" }
    const sands = { ...at(noblesse, 2), mainStatKey: "enerRech_" }
    const need = { sets: [{ key: "GladiatorsFinale", count: 4 }], mains: { sands: ["enerRech_"] } }
    const result = ask([flower, ...gladiator.slice(1)], [sands], need)
    expect(result?.picks?.map(pick => pick.setKey)).toEqual([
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
      suggestGear({ ...want(worn, [fresh]), expected }, NO_NEED, {})?.picks?.[0]
    expect(flower(false)).toBe(worn[0])
    expect(flower(true)).toBe(fresh)
  })

  it("puts an unleveled piece in an empty slot", () => {
    const worn = five("GladiatorsFinale", LOW, "Arlecchino").slice(1)
    const fresh = { ...at(five("GladiatorsFinale", CRIT), 0), level: 0 }
    expect(ask(worn, [fresh])?.picks?.[0]).toBe(fresh)
  })

  const withCirclet = (list: Artifact[], mainStatKey: string) =>
    list.map(each => (each.slotKey === "circlet" ? { ...each, mainStatKey } : each))
  const RICH = [
    { key: "critRate_", value: 14 },
    { key: "critDMG_", value: 14 },
  ]

  it("takes CRIT DMG once CRIT Rate in battle is full", () => {
    // Mavuika's Obsidian Codex adds 40 to CRIT Rate: with a circlet of it, over 100.
    const pool = withCirclet(five("ObsidianCodex", RICH), "critRate_")
    const spare = withCirclet(five("ObsidianCodex", RICH), "critDMG_").slice(4)
    const wanted = { ...want([], [...pool, ...spare]), character: hero("Mavuika") }
    const need = { sets: [{ key: "ObsidianCodex", count: 4 }], mains: {} }
    const full = suggestGear(wanted, need, {})
    expect(full?.picks?.[4]?.mainStatKey).toBe("critDMG_")
    expect(full?.next?.overflow).toBeGreaterThan(0)
    // By stat weights, what CRIT Rate goes past the cap counts for nothing either.
    const weighed = suggestGear(wanted, need, { entry: BY_WEIGHTS })
    expect(weighed?.picks?.[4]?.mainStatKey).toBe("critDMG_")
  })

  it("lets the player's cap on CRIT Rate count less of it", () => {
    const pool = [
      ...withCirclet(five("GladiatorsFinale", LOW), "critRate_"),
      ...withCirclet(five("GladiatorsFinale", LOW), "critDMG_").slice(4),
    ]
    const circlet = (goal: GearGoal) => ask([], pool, NO_NEED, goal)?.picks?.[4]?.mainStatKey
    expect(circlet({})).toBe("critRate_")
    expect(circlet({ critCap: 20 })).toBe("critDMG_")
  })

  it("reaches the Energy Recharge asked for first, and else comes as close as it can", () => {
    const strong = five("GladiatorsFinale", CRIT)
    const charged = five("GladiatorsFinale", [{ key: "enerRech_", value: 12 }])
    const count = (erFloor?: number) =>
      ask([], [...strong, ...charged], NO_NEED, { erFloor })?.picks?.filter(piece =>
        charged.includes(piece),
      ).length
    expect(count()).toBe(0)
    expect(count(100)).toBe(0)
    expect(count(120)).toBe(2)
    const never = ask([], [...strong, ...charged], NO_NEED, { erFloor: 200 })
    expect(never?.picks).toEqual(charged)
    expect(never?.next?.short).toBeCloseTo(40)
  })

  it("goes by the artifact score where the entry's number has reached its limit", () => {
    // Iansan's bonus to ATK stops at a limit, far below this much ATK.
    const attack = [{ key: "atk_", value: 40 }]
    const plain = five("ScrollOfTheHeroOfCinderCity", attack)
    const better = five("ScrollOfTheHeroOfCinderCity", [
      ...attack,
      { key: "enerRech_", value: 5 },
      { key: "critRate_", value: 3 },
    ])
    const wanted = { ...want([], [...plain, ...better]), character: hero("Iansan") }
    const entry = goalOf("Iansan", presetBuilds("Iansan")[0]).entry
    expect(entry).toBeDefined()
    expect(suggestGear(wanted, NO_NEED, { entry })?.picks).toEqual(better)
  })

  it("falls back on the default build's entry where the player's is not there", () => {
    const pool = five("GladiatorsFinale", CRIT)
    const entry = (goal: GearGoal) => ask([], pool, NO_NEED, goal)?.next?.entry
    const usual = entry({})
    expect(entry({ entry: "gone", fallback: BY_WEIGHTS })).toBe(BY_WEIGHTS)
    expect(entry({ entry: "gone", fallback: "gone too" })).toBe(usual)
    expect(entry({ entry: "gone" })).toBe(usual)
  })

  it("has no suggestion for a character without a score", () => {
    const pool = five("NoblesseOblige", CRIT)
    const wanted = { character: hero("Manekin"), weapon: undefined, worn: [], pool, expected: true }
    expect(suggestGear(wanted, NO_NEED, {})).toBeUndefined()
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
    for (const { setKey } of geared?.picks ?? []) {
      counts[setKey] = (counts[setKey] ?? 0) + 1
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

  it("goes by the first build while none is picked, whatever sets are worn", () => {
    const wanted = want(
      five("BloodstainedChivalry", LOW, "Arlecchino"),
      five("GladiatorsFinale", CRIT),
    )
    for (const picked of [undefined, "deleted"]) {
      const geared = gearFor(wanted, builds, picked)
      expect(geared?.by).toBe("g")
      expect(geared?.unadvised).toBe(false)
      expect(sets(geared)).toEqual({ GladiatorsFinale: 5 })
    }
  })

  it("shows a loss for the default build's sets, but advises it only where the player asked", () => {
    const worn = five("GladiatorsFinale", MID, "Arlecchino")
    const wanted = want(worn, five("BloodstainedChivalry", LOW))
    const [first, second] = builds
    if (!first || !second) throw new Error("no builds")
    // The same build as the default, and as another one the player picked.
    for (const [list, picked, unadvised] of [
      [[second, first], undefined, true],
      [[second, first], "b", true],
      [[first, second], "b", false],
    ] as const) {
      const geared = gearFor(wanted, list, picked)
      expect(geared?.by).toBe("b")
      expect(sets(geared)).toMatchObject({ BloodstainedChivalry: 4 })
      expect(geared?.next?.value).toBeLessThan(geared?.now.value ?? 0)
      expect(geared?.unadvised).toBe(unadvised)
    }
  })

  describe("a loss for the Energy Recharge asked for", () => {
    const [preset] = presetBuilds("Xiangling")
    const set = preset?.sets[0] ?? ""
    const erFloor = goalOf("Xiangling", preset).erFloor ?? 0
    const charge = (value: number) => ({ key: "enerRech_", value })
    const worn = five(set, [...CRIT, charge(4)], "Xiangling")
    const charged = five(set, [charge(20)])
    const wanted = { ...want(worn, charged), character: hero("Xiangling") }
    const first = preset ?? build("none", [])
    // Made from the default build, so it has the same Energy Recharge by default.
    const second = { ...first, id: "second" }

    it("is not advised where only the default asks for it", () => {
      const geared = gearFor(wanted, [first, second], undefined)
      expect(geared?.next?.recharge).toBeGreaterThan(geared?.now.recharge ?? 0)
      expect(geared?.next?.value).toBeLessThan(geared?.now.value ?? 0)
      expect(geared?.unadvised).toBe(true)
    })

    it("is advised once the player picked something else, or entered it", () => {
      for (const picked of ["second", CURRENT, ANY]) {
        const geared = gearFor(wanted, [first, second], picked)
        expect(geared?.next?.value).toBeLessThan(geared?.now.value ?? 0)
        expect(geared?.unadvised).toBe(false)
      }
      expect(gearFor(wanted, [{ ...first, erFloor }], undefined)?.unadvised).toBe(false)
      // Also where the default build asks for another set than the one worn.
      const other = five("NoblesseOblige", [...CRIT, ...CRIT], "Xiangling")
      const changing = { ...want(other, charged), character: hero("Xiangling") }
      const byDefault = gearFor(changing, [first], undefined)
      expect(byDefault?.next?.value).toBeLessThan(byDefault?.now.value ?? 0)
      expect(byDefault?.unadvised).toBe(true)
      expect(gearFor(changing, [{ ...first, erFloor }], undefined)?.unadvised).toBe(false)
    })
  })

  it("takes the first build saved as picked for none picked", () => {
    const worn = five("GladiatorsFinale", CRIT, "Arlecchino")
    const spare = { ...at(five("GladiatorsFinale", CRIT), 2), mainStatKey: "enerRech_" }
    const own = [build("g", ["GladiatorsFinale"], ["enerRech_"]), build("b", ["ThunderingFury"])]
    const wanted = want(worn, [spare, ...five("BloodstainedChivalry", LOW)])
    expect(gearFor(wanted, own, "g")).toEqual(gearFor(wanted, own, undefined))
  })

  it("keeps the sets worn, and fills what is empty, when any set is allowed", () => {
    // Four pieces and their effect; the rest of the bag, each of another set, is a little better.
    const worn = five("CrimsonWitchOfFlames", MID, "HuTao").slice(1)
    const names = ["Berserker", "Gambler", "Instructor", "Scholar", "TheExile"]
    const others = names.map((name, slot) => at(five(name, [{ key: "critRate_", value: 9 }]), slot))
    const geared = gearFor({ ...want(worn, others), character: hero("HuTao") }, [], ANY)
    expect(geared?.picks).toEqual([others[0], ...worn])
    expect(geared?.next?.value).toBeGreaterThan(geared?.now.value ?? 0)
  })

  it("advises no lower number for what the player did not ask for", () => {
    const keys = ["HuTao", "Ganyu", "Bennett", "Thoma", "Citlali", "KaedeharaKazuha", "Furina"]
    const number = (reading: Geared["next"]) =>
      reading?.kind === BY_WEIGHTS ? reading.score : (reading?.value ?? -1)
    for (const [seed, key] of keys.entries()) {
      const own = presetBuilds(key)
      const names = [...new Set(own.flatMap(each => each.sets)), "Berserker"]
      const pieces = drawn(seed + 1, names, 3)
      const worn = SLOTS.flatMap(slot =>
        pieces.filter(each => each.slotKey === slot && each.setKey === "Berserker").slice(0, 1),
      )
      const wanted = { ...want(worn, []), pool: pieces, character: hero(key) }
      const geared = gearFor(wanted, own, undefined)
      const lower = number(geared?.next) < number(geared?.now) * (1 - 1e-9)
      expect(geared?.unadvised).toBe(lower)
    }
  })

  it("does not try another build when the pieces cannot make up the one asked for", () => {
    const pool = five("GladiatorsFinale", LOW)
    const geared = gearFor(want([], pool), [build("t", ["ThunderingFury"]), ...builds], undefined)
    expect(geared).toMatchObject({ by: ANY, short: true })
  })

  it("keeps to the goal of the build picked when its sets cannot be made up", () => {
    const own = [
      { ...build("t", ["ThunderingFury"]), erFloor: 110 },
      { ...build("f", ["ThunderingFury"]), erFloor: 130 },
    ]
    const floor = (picked?: string) => gearFor(want([], others), own, picked)?.erFloor
    expect([floor(), floor("t"), floor("f"), floor(ANY)]).toEqual([110, 110, 130, 110])
  })

  it("fills only empty slots by stat weights alone, and lets go of what others took", () => {
    const worn = five("NoblesseOblige", LOW, "Arlecchino")
    const others = five("BloodstainedChivalry", CRIT)
    const own = [{ ...build("t", ["ThunderingFury"]), entry: BY_WEIGHTS }]
    const partly = gearFor(want(worn.slice(1), others), own, undefined)
    expect(partly?.by).toBe(CURRENT)
    expect(partly?.picks).toEqual([others[0], ...worn.slice(1)])
    // Someone before has the flower: what is left of the worn pieces is no reason to stay.
    const taken = gearFor(
      { ...want(worn, others), pool: [...worn.slice(1), ...others] },
      own,
      undefined,
    )
    expect(taken).toMatchObject({ by: ANY, short: true })
    expect(taken?.picks).toHaveLength(5)
    expect(taken?.picks).not.toContain(worn[0])
  })

  it("does not break up what is worn by stat weights alone", () => {
    const worn = five("NoblesseOblige", LOW, "Arlecchino")
    const own = [{ ...build("t", ["ThunderingFury"]), entry: BY_WEIGHTS }]
    const geared = gearFor(want(worn, five("BloodstainedChivalry", CRIT)), own, undefined)
    expect(geared).toMatchObject({ by: CURRENT, short: true })
    expect(geared?.picks).toEqual(worn)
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
    expect(auto?.picks).toEqual(worn)
    const second = [build("t", ["ThunderingFury"]), ...own]
    expect(gearFor(want(worn, [spare]), second, "g")?.picks?.[2]).toBe(spare)
  })
})

/** Pieces with rolls drawn from a fixed sequence, so every run sees the same. */
function drawn(seed: number, sets: readonly string[], each: number): Artifact[] {
  let state = seed
  const next = (n: number) => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return Math.floor((state / 2 ** 32) * n)
  }
  const from = <T>(list: readonly T[]): T => list[next(list.length)] as T
  const mains: Record<SlotKey, readonly string[]> = {
    flower: ["hp"],
    plume: ["atk"],
    sands: ["atk_", "hp_", "eleMas", "enerRech_"],
    goblet: ["pyro_dmg_", "atk_", "hp_"],
    circlet: ["critRate_", "critDMG_", "atk_"],
  }
  const rolls: Record<string, number> = {
    hp_: 5,
    atk_: 5,
    atk: 17,
    eleMas: 20,
    critRate_: 3.3,
    critDMG_: 6.6,
    enerRech_: 5.5,
  }
  return SLOTS.flatMap(slot =>
    sets.flatMap(setKey =>
      Array.from({ length: each }, () => {
        const mainStatKey = from(mains[slot])
        const keys = Object.keys(rolls).filter(key => key !== mainStatKey)
        const substats = keys
          .splice(next(keys.length - 3), 4)
          .map(key => ({ key, value: (rolls[key] ?? 0) * (1 + next(4)) }))
        return { ...piece(setKey, slot, 0, mainStatKey), substats }
      }),
    ),
  )
}

/** The best pick there is, by trying them all. */
function enumerated(judge: Judge, pieces: readonly Artifact[], need: GearNeed) {
  const sets: Sets = need.sets.map(({ key, count }) => [key, count])
  const lists = SLOTS.map(slot => pieces.filter(each => each.slotKey === slot))
  const rate = (sum: Sum) => ({
    short: judge.short(sum),
    value: judge.value(sum, sets),
    score: 0,
  })
  let best: ReturnType<typeof rate> | undefined
  const walk = (slot: number, sum: Sum, counts: readonly number[]) => {
    const missing = need.sets.reduce(
      (total, { count }, i) => total + Math.max(0, count - (counts[i] ?? 0)),
      0,
    )
    if (missing > SLOTS.length - slot) return
    const list = lists[slot]
    if (!list) {
      const at = rate(sum)
      if (!best || better(at, best)) best = at
      return
    }
    for (const each of list) {
      const of = need.sets.findIndex(({ key }) => key === each.setKey)
      const next = of < 0 ? counts : counts.with(of, (counts[of] ?? 0) + 1)
      walk(slot + 1, plus(sum, judge.sumOf(each)), next)
    }
  }
  walk(
    0,
    judge.start(sets),
    need.sets.map(() => 0),
  )
  const found = bestGear(judge, pieces, need)
  const sum = found?.reduce((total, each) => plus(total, judge.sumOf(each)), judge.start(sets))
  return { best, found: sum && rate(sum) }
}

describe("the search against trying every pick", () => {
  const four = { sets: [{ key: "CrimsonWitchOfFlames", count: 4 }], mains: {} }
  const two = {
    sets: [
      { key: "CrimsonWitchOfFlames", count: 2 },
      { key: "GladiatorsFinale", count: 2 },
    ],
    mains: {},
  }
  it.each<[string, string, GearNeed, GearGoal, boolean]>([
    ["four of a set", "HuTao", four, {}, false],
    ["two and two", "HuTao", two, {}, false],
    ["any set", "Arlecchino", NO_NEED, {}, false],
    ["stat weights", "HuTao", four, { entry: BY_WEIGHTS, critCap: 60 }, false],
    ["an Energy Recharge to reach", "Xiangling", four, { erFloor: 160 }, false],
    ["one out of reach", "Xiangling", two, { erFloor: 400 }, false],
    ["levels to come", "HuTao", four, {}, true],
  ])("finds the best for %s", (_, key, need, goal, expected) => {
    for (const seed of [1, 2, 3]) {
      const pieces = drawn(seed, ["CrimsonWitchOfFlames", "GladiatorsFinale"], 3).map((each, i) =>
        expected && i % 3 === 0 ? { ...each, level: 0 } : each,
      )
      const judge = judgeOf({ ...want([], []), character: hero(key), expected }, goal)
      if (!judge) throw new Error("no judge")
      const { best, found } = enumerated(judge, pieces, need)
      expect(found?.short).toBeCloseTo(best?.short ?? -1, 6)
      expect(found?.value).toBeCloseTo(best?.value ?? -1, 4)
    }
  })
})
