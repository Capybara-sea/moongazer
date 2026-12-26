// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { type Artifact, SLOTS } from "@/domain/good"
import { piece } from "./fixtures/artifacts"
import {
  type Buffs,
  DEFAULT_ODETTE_FILTERS,
  type OdetteFilters,
  requiredBonuses,
} from "./odetteFilters"
import { searchOdette } from "./odetteSearch"
import { damageInput, type Engine, odetteCandidates } from "./ysin"

const character = {
  key: "Odette",
  level: 90,
  ascension: 6,
  constellation: 6,
  talent: { auto: 1, skill: 10, burst: 9 },
}
const weapon = {
  key: "WhitelakeFrostfeather",
  level: 90,
  ascension: 6,
  refinement: 1,
  location: "Odette",
  lock: false,
}
const furnace = "HeartOfTheFurnace"
const emblem = "EmblemOfSeveredFate"
const shadow = "DisenchantmentInDeepShadow"
const buffs: Buffs = {
  atk_: 40,
  atk: 450,
  critRate_: 10,
  critDMG_: 15,
  eleMas: 90,
  enerRech_: 10.5,
  cryo_dmg_: 5,
  allDmg: 25,
  stellarDmg: 35,
}

it("maps one set to four pieces and two distinct sets to two pairs", () => {
  expect(requiredBonuses([])).toEqual([])
  expect(requiredBonuses([emblem])).toEqual(["2150200", "2150201"])
  expect(requiredBonuses([emblem, furnace])).toEqual(["2150200", "2150480"])
  expect(requiredBonuses([emblem, emblem])).toBeUndefined()
  expect(requiredBonuses([emblem, furnace, shadow])).toBeUndefined()
  expect(requiredBonuses(["Unknown"])).toBeUndefined()
})

const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]
const full = SLOTS.map(slot => piece(slot, furnace))
function input(pieces: Artifact[], bonuses: Buffs = {}, sword = weapon) {
  const build = damageInput(character, sword, pieces, undefined, bonuses)
  if (!build) throw new Error("missing build")
  return build
}
function candidates(bag: Artifact[], changes: Partial<OdetteFilters>) {
  const study = odetteCandidates(character, weapon, bag, { ...DEFAULT_ODETTE_FILTERS, ...changes })
  if (!study) throw new Error("missing search")
  return study
}

describe.skipIf(!local)("Odette's constrained rotation", () => {
  it("counts base, weapon, set, main stat, substat and external recharge exactly once", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const build = input(full)
    expect((await engine.evaluate(build))?.recharge).toBeCloseTo(100, 9)
    const sword = { ...weapon, key: "FavoniusSword" }
    const empty = await engine.evaluate(input(full, {}, sword))
    if (!empty) throw new Error("missing weapon")
    expect(empty.recharge).toBeCloseTo(161.25, 2)
    const parts = SLOTS.map(slot => piece(slot, emblem))
    const mixed = parts.map(p =>
      p.slotKey === "sands"
        ? { ...p, mainStatKey: "enerRech_" }
        : p.slotKey === "flower"
          ? { ...p, substats: [{ key: "enerRech_", value: 6.48 }] }
          : p,
    )
    const answer = await engine.evaluate(input(mixed, { enerRech_: 15 }, sword))
    expect(answer?.recharge).toBeCloseTo(empty.recharge + 20 + 51.8 + 6.48 + 15, 8)
    const base = await engine.evaluate(input(parts))
    const withER = await engine.evaluate(input(parts, { enerRech_: 30 }))
    expect(base?.recharge).toBeCloseTo(120)
    expect(withER?.expected).toBeGreaterThan(base?.expected ?? Infinity)
  })

  it("does not promote a rounded near miss or silently relax a missing set", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const bag = full.map(p => ({ ...p, substats: [{ key: "enerRech_", value: 6.48 }] }))
    const options = { sets: [furnace], minRecharge: 140, buffs: { enerRech_: 7.56 } }
    const miss = await searchOdette(candidates(bag, options), engine)
    expect(miss?.infeasible).toBe("recharge")
    expect(miss?.indices).toHaveLength(0)
    expect(miss?.expanded).toBe(0)
    const exact = await searchOdette(
      candidates(bag, { ...options, buffs: { enerRech_: 7.6 } }),
      engine,
    )
    expect(exact?.indices).toHaveLength(5)
    const absent = await searchOdette(candidates(bag, { sets: [emblem] }), engine)
    expect(absent?.infeasible).toBe("sets")
    expect(absent?.indices).toHaveLength(0)
    expect(
      odetteCandidates(character, weapon, bag, { ...options, minRecharge: 99 }),
    ).toBeUndefined()
    expect(
      odetteCandidates(character, weapon, bag, { ...options, buffs: { stellarDmg: -2 } }),
    ).toBeUndefined()
  })

  it("applies all DMG to Cryo hits and stellar bonus to the reaction zone separately", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    async function damage(b: Buffs) {
      const n = await engine.damage(input(full, b))
      if (!n) throw new Error("missing damage")
      return n
    }
    const base = await damage({})
    const normal = await damage({ allDmg: 30 })
    const stellar = await damage({ stellarDmg: 30 })
    expect(normal).toBeGreaterThan(base)
    expect(stellar).toBeGreaterThan(base)
    expect(normal).toBeCloseTo(await damage({ cryo_dmg_: 30 }), 6)
    expect(await damage({ allDmg: 30, stellarDmg: 30 })).toBeCloseTo(normal + stellar - base, 6)
    const plusMastery = await damage({ eleMas: 180 })
    expect(plusMastery).toBeGreaterThan(base)
    expect(await damage({ eleMas: 180, stellarDmg: 30 })).toBeCloseTo(
      plusMastery + stellar - base,
      6,
    )
    const combined = await engine.evaluate(input(full, buffs))
    const percentOnly = await engine.evaluate(input(full, { atk_: 40 }))
    expect((combined?.attack ?? 0) - (percentOnly?.attack ?? 0)).toBe(450)
    expect(await damage({ critRate_: 10 })).toBeGreaterThan(base)
    expect(await damage({ critDMG_: 10 })).toBeGreaterThan(base)
  })

  it("matches exhaustive Ysin damage for unrestricted sets, a four-piece set and two pairs", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const groups = SLOTS.map((slot, i) =>
      [furnace, emblem, shadow].map((set, j) => {
        const p = piece(slot, set, 31.08 - j * 7.77)
        p.substats.push({ key: "enerRech_", value: 3.5 + i + 3 * j })
        return p
      }),
    )
    const rows = groups.reduce<Artifact[][]>(
      (rows, group) => rows.flatMap(row => group.map(p => [...row, p])),
      [[]],
    )
    const bag = groups.flat()
    const reference = []
    for (const row of rows) {
      const score = await engine.evaluate(input(row, buffs))
      if (!score) throw new Error("missing rotation")
      reference.push({ row, score })
    }
    for (const sets of [[], [emblem], [shadow], [emblem, furnace], [furnace, emblem]]) {
      const minRecharge = 151
      const pool = reference.filter(
        ({ row, score }) =>
          score.recharge >= minRecharge &&
          sets.every(
            set => row.filter(p => p.setKey === set).length >= (sets.length === 1 ? 4 : 2),
          ),
      )
      const result = await searchOdette(candidates(bag, { sets, minRecharge, buffs }), engine)
      if (!result || !pool.length) throw new Error("missing result")
      const match = pool.find(({ row }) => row.every((p, i) => bag[result.indices[i] ?? -1] === p))
      expect(match?.score.expected).toBe(Math.max(...pool.map(entry => entry.score.expected)))
    }
  }, 20000)
})
