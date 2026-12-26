// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { SLOTS } from "@/domain/good"
import { combine } from "./damageSearch"
import { piece } from "./fixtures/artifacts"
import { DEFAULT_ODETTE_FILTERS } from "./odetteFilters"
import { type OdetteSearch, searchOdette } from "./odetteSearch"
import { type DamageInput, damageInput, type Engine, odetteCandidates } from "./ysin"

const base = {
  avatarId: "10000150",
  rotation: undefined,
  level: 90,
  ascension: 6,
  talent: { auto: 1, skill: 9, burst: 8 },
  constellation: 0,
  weapon: { itemId: "11520", level: 90, ascension: 6, refinement: 1 },
}

function searchFor(sets: string[][]): OdetteSearch {
  return {
    kind: "odette",
    requiredBonuses: [],
    minRecharge: 100,
    base,
    slots: SLOTS.map((slot, i) =>
      (sets[i] ?? []).map((set, j) => ({
        set,
        slot,
        index: 10 * i + j,
        main: { type: "FIGHT_PROP_ATTACK", value: 1 },
        subs: { FIGHT_PROP_CRITICAL: 17 - j, FIGHT_PROP_CRITICAL_HURT: 3 * j + i },
      })),
    ),
  }
}

function example(target: string) {
  const rotation = "sample"
  function value(ids: string[], atk: number, cr: number, cd: number) {
    const bonus = ids.join(",") === target ? 1000 : 0
    return (100 + bonus + atk) * (1 + Math.min(1, 0.5 + cr) * (1 + cd))
  }
  async function odetteModel(input: OdetteSearch["base"], ids: string[]) {
    if (ids.length) expect(input.rotation).toBe(rotation)
    return {
      rotation,
      baseAttack: 700,
      recharge: 100,
      value: (atk: number, cr: number, cd: number) => value(ids, atk, cr, cd),
    }
  }
  async function evaluate(input: DamageInput) {
    expect(input.rotation).toBe(rotation)
    const { activeSetIds, totalSubStats, mainStats } = input.artifactData
    const atk = Object.values(mainStats).reduce((sum, p) => sum + p.value, 0)
    const cr = (totalSubStats.FIGHT_PROP_CRITICAL ?? 0) / 100
    const cd = (totalSubStats.FIGHT_PROP_CRITICAL_HURT ?? 0) / 100
    return { expected: value(activeSetIds, atk, cr, cd), attack: atk, recharge: 100, rotation }
  }
  return { odetteModel, evaluate }
}

describe("maximum expected rotation damage", () => {
  it.each([
    ["", ["A", "B", "C", "D", "E"]],
    ["2A0", ["B", "A", "C", "A", "A"]],
    ["2B0,2A0", ["B", "A", "A", "B", "C"]],
    ["2B0,2A0", ["B", "A", "A", "B", "B"]],
    ["2A0,2A1", ["A", "B", "A", "A", "A"]],
    ["2A0,2A1", ["A", "A", "A", "A", "A"]],
  ] as const)("covers bonus order %s for %s", async (key, sets) => {
    const study = searchFor(sets.map(set => [set]))
    const result = await searchOdette(study, example(key))
    expect(result?.indices).toHaveLength(5)
    expect(result?.total).toBe(1)
  })

  it("keeps candidates below sixth place and honors the critical rate cap", async () => {
    const study = searchFor(SLOTS.map(() => ["B", "C", "D", "E", "F", "G", "A"]))
    const result = await searchOdette(study, example("2A0,2A1"))
    expect(result?.total).toBe(7 ** 5)
    expect(result?.indices).toEqual([6, 16, 26, 36, 46])
    expect(result?.expanded).toBeLessThan(7 ** 5)
  })

  it("returns no winner for missing slots, unsupported bonuses or a failed cross-check", async () => {
    const engine = example("2A0,2A1")
    const study = searchFor(SLOTS.map(() => ["A", "B"]))
    expect(await searchOdette(searchFor([]), engine)).toBeUndefined()
    expect(
      await searchOdette(study, {
        ...engine,
        odetteModel: (b, ids) =>
          ids.includes("2B0") ? Promise.resolve(null) : engine.odetteModel(b, ids),
      }),
    ).toBeUndefined()
    expect(
      await searchOdette(study, {
        ...engine,
        evaluate: async () => ({ rotation: "sample", expected: 1, attack: 1, recharge: 100 }),
      }),
    ).toBeUndefined()
  })
})

const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]
describe.skipIf(!local)("Odette with local Ysin rules", () => {
  const character = { ...base, key: "Odette" }
  const weapon = {
    ...base.weapon,
    key: "WhitelakeFrostfeather",
    location: character.key,
    lock: true,
  }

  it("uses every +20 five-star piece, including borrowed gear and any main stat", () => {
    const bag = SLOTS.map(slot => piece(slot, "BlizzardStrayer"))
    const pool = [
      ...bag,
      { ...piece("sands", "GladiatorsFinale"), location: "Other", mainStatKey: "hp_" },
      { ...piece("sands", "GladiatorsFinale"), level: 19 },
      { ...piece("sands", "GladiatorsFinale"), rarity: 4, level: 16 },
    ]
    const study = odetteCandidates(character, weapon, pool)
    expect(study?.slots.flat()).toHaveLength(6)
    expect(study?.slots[2]?.[1]?.index).toBe(5)
    expect(odetteCandidates(character, weapon, [...pool, piece()])).toBeUndefined()
    expect(odetteCandidates(character, undefined, pool)).toBeUndefined()
    for (const percent of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        odetteCandidates(character, weapon, pool, {
          ...DEFAULT_ODETTE_FILTERS,
          buffs: { atk_: percent },
        }),
      ).toBeUndefined()
      expect(damageInput(character, weapon, bag, undefined, { atk_: percent })).toBeUndefined()
    }
  })

  it("adds the specified percentage of base ATK once before Ysin's conversions", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const pieces = SLOTS.map(slot => piece(slot, "HeartOfTheFurnace"))
    const plain = damageInput(character, weapon, pieces)
    const buffed = damageInput(character, weapon, pieces, undefined, { atk_: 40.5 })
    if (!plain || !buffed) throw new Error("missing build")
    const model = await engine.odetteModel(plain, [])
    if (!model) throw new Error("missing model")
    const before = await engine.evaluate(plain)
    const after = await engine.evaluate(buffed)
    const reference = await engine.evaluate({
      ...plain,
      artifactData: {
        ...plain.artifactData,
        totalSubStats: { ...plain.artifactData.totalSubStats, FIGHT_PROP_ATTACK_PERCENT: 40.5 },
      },
    })
    if (!before || !after || !reference) throw new Error("missing damage")
    expect(Math.abs(after.attack - before.attack - 0.405 * model.baseAttack)).toBeLessThan(1)
    expect(after.expected / reference.expected).toBeCloseTo(1, 10)
    expect(after.expected).toBeGreaterThan(before.expected)
    expect((await engine.evaluate(plain))?.expected).toBe(before.expected)
  })

  it("changes the winning flower when extra ATK makes CRIT DMG more valuable", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const set = "HeartOfTheFurnace"
    const fixed = SLOTS.slice(1).map(slot => {
      const p = piece(slot, set)
      return { ...p, mainStatKey: slot === "goblet" ? "atk_" : p.mainStatKey, substats: [] }
    })
    const flowers = [
      { ...piece("flower", set), substats: [{ key: "atk_", value: 23.32 }] },
      piece("flower", set, 23.31),
    ]
    for (const pct of [0, 40]) {
      const study = odetteCandidates(character, weapon, [...flowers, ...fixed], {
        ...DEFAULT_ODETTE_FILTERS,
        buffs: { atk_: pct },
      })
      if (!study) throw new Error("missing search")
      const best = await searchOdette(study, engine)
      if (!best) throw new Error("missing winner")
      const values = []
      for (const flower of flowers) {
        const input = damageInput(character, weapon, [flower, ...fixed], best.rotation, {
          atk_: pct,
        })
        if (!input) throw new Error("missing build")
        values.push((await engine.damage(input)) ?? 0)
      }
      expect(best.indices[0]).toBe(values.indexOf(Math.max(...values)))
      expect(best.indices[0]).toBe(pct === 0 ? 0 : 1)
    }
  })

  it.each([0, 40])(
    "matches exhaustive Ysin evaluation with an extra %d%% ATK",
    async attackBonusPercent => {
      if (!local) throw new Error("missing engine")
      const engine = await local()
      const study = searchFor(SLOTS.map(() => ["15020", "15046", "14001"]))
      study.base = { ...base, buffs: { atk_: attackBonusPercent } }
      for (const [i, slot] of study.slots.entries()) {
        for (const [j, item] of slot.entries()) {
          item.main =
            i === 3 && j === 1
              ? { type: "FIGHT_PROP_ICE_ADD_HURT", value: 0.466 }
              : { type: "FIGHT_PROP_ATTACK_PERCENT", value: j * 0.25 }
          item.subs.FIGHT_PROP_ELEMENT_MASTERY = (i + 1) * j * 12
          item.subs.FIGHT_PROP_ATTACK = (i + 1) * 7
          item.subs.FIGHT_PROP_CHARGE_EFFICIENCY = 65 - j * 20
          item.subs.FIGHT_PROP_CRITICAL = 10 + j * 9
        }
      }
      const result = await searchOdette(study, engine)
      if (!result) throw new Error("no result")
      const rows = study.slots.reduce<OdetteSearch["slots"]>(
        (rows, slot) => rows.flatMap(row => slot.map(item => [...row, item])),
        [[]],
      )
      let best = 0
      let winner = 0
      for (const row of rows) {
        const full = await engine.evaluate({ ...study.base, artifactData: combine(row) })
        if (!full || full.rotation !== result.rotation) throw new Error("unexpected rotation")
        best = Math.max(best, full.expected)
        if (row.every((item, i) => result.indices[i] === item.index)) winner = full.expected
      }
      expect(result.total).toBe(rows.length)
      expect(winner).toBe(best)
    },
    20000,
  )

  it("handles caps and constellation hits and rejects unsupported weapon conversions", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const unsupported = { ...base.weapon, itemId: "11505" }
    expect(await engine.odetteModel({ ...base, weapon: unsupported }, [])).toBeNull()
    const max = { ...base, constellation: 6 }
    for (const ids of [[], ["2150200", "2150201"], ["2150460", "2140010"]]) {
      const model = await engine.odetteModel(max, ids)
      if (!model) throw new Error("missing damage model")
      for (const factor of [0.1, 1, 2]) {
        const artifactData = {
          activeSetIds: ids,
          mainStats: { goblet: { type: "FIGHT_PROP_ICE_ADD_HURT", value: 0.466 } },
          totalSubStats: {
            FIGHT_PROP_ATTACK_PERCENT: 144 * factor,
            FIGHT_PROP_CRITICAL: 84 * factor,
            FIGHT_PROP_CRITICAL_HURT: 130 * factor,
            FIGHT_PROP_ELEMENT_MASTERY: 160 * factor,
            FIGHT_PROP_CHARGE_EFFICIENCY: 155 * factor,
          },
        }
        const damage = await engine.damage({ ...max, artifactData, rotation: model.rotation })
        const fast = model.value(
          1.44 * factor * model.baseAttack,
          0.84 * factor,
          1.3 * factor,
          160 * factor,
          0.466,
          1.55 * factor,
        )
        expect(fast / (damage ?? 1)).toBeCloseTo(1, 10)
      }
    }
  })
})
