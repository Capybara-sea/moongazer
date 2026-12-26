// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { GameGear } from "@/lib/backend/games"
import { discPlans } from "./discPlans"
import { cappedWeightedValue, discMains, scoreDiscs } from "./discScore"
import { entry, scanNames } from "./gameCatalog"

function lines(...keys: string[]) {
  return keys.map(key => ({ key, value: 1 }))
}

function disc(overrides: Partial<GameGear> = {}): GameGear {
  return {
    set: "31300",
    slot: "1",
    main: "hp",
    mainValue: null,
    rarity: "S",
    stats: lines("atk", "def", "pen"),
    level: 0,
    owner: null,
    locked: false,
    ownerUnknown: false,
    ...overrides,
  }
}

function spare(overrides: Partial<GameGear> = {}) {
  return disc({ stats: lines("crit_", "crit_dmg_", "atk_", "anomProf"), ...overrides })
}

it("has one plan per Agent with known sets and legal main stats for all variable slots", () => {
  const ids = new Set(discPlans.map(p => p.agent))
  expect(ids.size).toBe(discPlans.length)
  expect(scanNames("zzz", "characters").every(([id]) => ids.has(id))).toBe(true)
  for (const p of discPlans) {
    expect(Boolean(entry("zzz", "characters", p.agent))).toBe(true)
    expect(new Set([p.four, ...p.two]).size).toBe(3)
    expect([p.four, ...p.two].every(id => entry("zzz", "sets", id))).toBe(true)
    for (const slot of ["4", "5", "6"]) {
      expect(p.mains.some(key => discMains[slot]?.includes(key))).toBe(true)
    }
    expect(Math.max(...Object.values(p.weights))).toBe(1)
  }
})

it("scores Sunbringer's DEF and PEN rolls independently of Claret's", () => {
  const gear = [
    disc({ stats: lines("crit_", "crit_dmg_", "def_", "pen") }),
    disc({ stats: lines("crit_", "crit_dmg_", "def", "pen") }),
  ]
  const [percent, flat] = scoreDiscs(gear, "1601")
  const [other] = scoreDiscs(gear, "1611")
  expect(percent?.selected?.expected).toBeCloseTo(2.25 * (1 + 0.7 + 0.7 + 0.4))
  expect(flat?.selected?.expected).toBeCloseTo(2.25 * (1 + 0.7 + 0.25 + 0.4))
  expect(other?.selected?.expected).toBeCloseTo(2.25 * (1 + 0.9 + 0.95 + 0.3))
})

it("scores only substat rolls across fixed, recommended and other legal mains and sets", () => {
  const stats = [
    { key: "crit_", value: 3 },
    { key: "crit_dmg_", value: 1 },
    { key: "def_", value: 4 },
    { key: "hp", value: 1 },
  ]
  const full = disc({ stats, level: 15, slot: "5", main: "fire_dmg_", set: "34300" })
  const results = scoreDiscs(
    [
      full,
      { ...full, main: "ice_dmg_", set: "31300" },
      { ...full, main: "atk", slot: "2", set: "34200" },
    ],
    "1601",
  )
  expect(results.map(row => row?.selected?.score)).toEqual([31.2, 31.2, 31.2])
  expect(results[0]?.selected?.equivalentCrit).toBe(15.6)
})

it("uses the displayed CRIT percentages at each rank without a seven-roll cap", () => {
  for (const [rarity, level, rate, damage] of [
    ["B", 9, 0.8, 3.2],
    ["A", 12, 3.2, 9.6],
    ["S", 15, 7.2, 19.2],
  ] as const) {
    const stats = [
      { key: "crit_rate_", value: rate },
      { key: "crit_dmg_", value: damage },
      { key: "atk_", value: rarity === "S" ? 3 : rarity === "A" ? 2 : 1 },
      { key: "anomProf", value: rarity === "S" ? 9 : rarity === "A" ? 6 : 3 },
    ]
    const gear = disc({ rarity, level, mainValue: 100, stats })
    expect(scoreDiscs([gear], "1601")[0]?.selected?.score).toBeCloseTo(2 * rate + 0.7 * damage)
  }
})

it("counts PEN and flat DEF using their own steps before the CRIT conversion", () => {
  const gear = disc({
    level: 15,
    mainValue: 2200,
    stats: [
      { key: "pen", value: 27 },
      { key: "def", value: 30 },
      { key: "def_", value: 9.6 },
      { key: "atk", value: 19 },
    ],
  })
  const rating = scoreDiscs([gear], "1601")[0]?.selected
  expect(rating?.expected).toBeCloseTo(3 * 0.4 + 2 * 0.25 + 2 * 0.7)
  expect(rating?.equivalentCrit).toBe(7.44)
  expect(rating?.score).toBe(14.88)
})

it("accounts for a new line before the remaining upgrades and excludes the main stat", () => {
  const three = disc({ slot: "4", main: "crit_", stats: lines("hp", "def", "pen") })
  const four = disc({ slot: "4", main: "crit_", stats: lines("hp", "def", "pen", "atk_") })
  const [a, b] = scoreDiscs([three, four], "1021")
  // A fourth line can be flat ATK, ATK%, CRIT DMG, HP%, DEF% or Anomaly Proficiency.
  expect(a?.selected?.expected).toBeCloseTo(2 * (0.3 + (90 * 0.35 + 90 * 0.85 + 80) / 540))
  expect(b?.selected?.expected).toBeCloseTo((0.3 + 0.85) * (1 + 5 / 4))
})

it("projects a partially upgraded disc before applying each Agent's weights", () => {
  const piece = disc({
    level: 3,
    stats: [{ key: "crit_dmg_", value: 2 }, ...lines("def_", "pen", "atk")],
  })
  const [a] = scoreDiscs([piece], "1601")
  const [b] = scoreDiscs([piece], "1611")
  expect(a?.selected?.expectedByStat).toEqual({ crit_dmg_: 3, def_: 2, pen: 2, atk: 2 })
  expect(b?.selected?.expectedByStat).toEqual(a?.selected?.expectedByStat)
  expect(a?.selected?.score).toBeCloseTo((3 * 0.7 + 2 * 0.7 + 2 * 0.4) * 4.8)
})

it("rounds halfway values consistently regardless of substat order", () => {
  const stats = lines("def", "def_", "crit_dmg_", "pen")
  const result = scoreDiscs([disc({ stats }), disc({ stats: stats.toReversed() })])
  expect(result.every(row => row?.maxRolls === 5.63)).toBe(true)
})

it("converts S-Rank values to rolls and does not project beyond maximum level", () => {
  const max = spare({
    level: 15,
    stats: [
      { key: "crit_", value: 3 },
      { key: "crit_dmg_", value: 3 },
      { key: "atk_", value: 2 },
      { key: "anomProf", value: 1 },
    ],
  })
  const actual = disc({
    mainValue: 2200,
    level: 15,
    stats: [
      { key: "crit_rate_", value: 7.2 },
      { key: "crit_dmg_", value: 14.4 },
      { key: "atk_", value: 6 },
      { key: "anomProf", value: 9 },
    ],
  })
  const [rolls, values] = scoreDiscs([max, actual], "1021")
  expect(rolls?.selected?.expected).toBeCloseTo(7.7)
  expect(values?.selected?.expected).toBeCloseTo(7.7)
  expect(values?.selected?.score).toBe(36.96)
  expect(values?.best.score).toBe(rolls?.best.score)
  expect(rolls?.verdict).toBe("protected")
})

it("uses the correct flat stat increments and level caps for lower ranks", () => {
  for (const [rarity, value, cap] of [
    ["A", 15, 12],
    ["B", 7, 9],
  ] as const) {
    const piece = disc({ rarity, stats: lines("atk", "def") })
    const actual = disc({
      rarity,
      mainValue: 200,
      stats: [
        { key: "atk", value },
        { key: "def", value: rarity === "A" ? 10 : 5 },
      ],
    })
    const [rolls, values, over] = scoreDiscs([piece, actual, disc({ ...piece, level: cap + 1 })])
    expect(rolls?.best.score).toBeGreaterThan(0)
    expect(values?.best.score).toBe(rolls?.best.score)
    expect(over === undefined).toBe(true)
  }
})

it("requires two clearly better spare discs of exactly the same kind", () => {
  expect(scoreDiscs([disc(), spare()])[0]?.verdict).toBe("review")
  const [low] = scoreDiscs([disc(), spare(), spare({ locked: true })])
  expect(low?.verdict).toBe("low")
  expect(low?.replacements).toBe(2)
  for (const other of [
    spare({ set: "31000" }),
    spare({ owner: "1011" }),
    spare({ ownerUnknown: true }),
    spare({ slot: "3", main: "def" }),
    disc(),
    disc({ rarity: "A" }),
  ]) {
    expect(scoreDiscs([disc(), spare(), other])[0]?.verdict).toBe("review")
  }
  const variable = { slot: "5", main: "electric_dmg_" }
  const [mismatch] = scoreDiscs([
    disc(variable),
    spare(variable),
    spare({ slot: "5", main: "ice_dmg_" }),
  ])
  expect(mismatch?.replacements).toBeLessThan(2)
})

it("keeps rated but protected discs out of the discard list and rejects incomplete data", () => {
  for (const d of [
    disc({ locked: true }),
    disc({ owner: "1011" }),
    disc({ ownerUnknown: true }),
    disc({ level: 1 }),
  ]) {
    expect(scoreDiscs([d, spare(), spare()])[0]?.verdict).toBe("protected")
  }
  for (const d of [
    disc({ set: "" }),
    disc({ slot: "2" }),
    disc({ level: 15 }),
    disc({ stats: [] }),
    disc({ stats: lines("atk", "atk", "def") }),
    disc({ stats: lines("atk", "def", "hp") }),
    disc({ stats: lines("atk", "def", "unknown") }),
    disc({ rarity: "unknown" }),
  ]) {
    expect(scoreDiscs([d, spare(), spare()])[0] === undefined).toBe(true)
  }
})

it("rates for each Agent without changing the full-roster decision", () => {
  const hp = disc({ set: "33100", stats: lines("hp_", "crit_", "crit_dmg_") })
  const def = disc({ set: "34300", stats: lines("def_", "crit_", "crit_dmg_") })
  const gear = [disc(), spare(), spare(), hp, def]
  const base = scoreDiscs(gear)
  for (const plan of discPlans) {
    const ratings = scoreDiscs(gear, plan.agent)
    expect(ratings.every((v, i) => v?.verdict === base[i]?.verdict)).toBe(true)
    expect(ratings.every(v => v?.selected?.agent === plan.agent)).toBe(true)
  }
  expect(base[3]?.best.score).toBeGreaterThan(24)
  expect(base[4]?.best.score).toBeGreaterThan(24)
})

it("applies a stat cap to the incremental part of a projection", () => {
  expect(
    cappedWeightedValue(
      { crit_: 2, def_: 1 },
      { crit_: 5, def_: 3 },
      { crit_: 1, def_: 0.7 },
      {
        crit_: 4,
      },
    ),
  ).toBeCloseTo(2 + 1.4)
})
