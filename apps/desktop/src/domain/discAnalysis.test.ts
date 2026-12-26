// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { GameGear } from "@/lib/backend/games"
import { analyzeDiscs, rankSources } from "./discAnalysis"
import { allocate, type InventoryDisc } from "./discBuilds"
import {
  discStages,
  dropTable,
  finishDisc,
  mainProbability,
  slotProbability,
  slots,
} from "./discDrops"
import {
  activePolicies,
  budget,
  defaultSettings,
  eligible,
  pairAdjustment,
  points,
} from "./discPolicy"
import { peakRarity, rarityModel } from "./discRarity"
import { discMains } from "./discScore"
import { scanNames } from "./gameCatalog"

function star() {
  const policy = activePolicies(defaultSettings).find(p => p.agent === "1601")
  if (!policy) throw new Error("Missing plan")
  return policy
}

describe("a full S-Rank roll distribution", () => {
  it("accounts for all slots, EX mains and 32 distinct stage drops", () => {
    expect(slots.reduce((s, k) => s + slotProbability(k), 0)).toBeCloseTo(1, 12)
    for (const slot of slots) {
      expect(discMains[slot]?.reduce((s, m) => s + mainProbability(slot, m), 0)).toBeCloseTo(1, 12)
    }
    expect(mainProbability("4", "crit_")).toBeCloseTo(12 / 99)
    expect(mainProbability("5", "fire_dmg_")).toBeCloseTo(6 / 105)
    expect(mainProbability("5", "ice_dmg_")).toEqual(mainProbability("5", "fire_dmg_"))
    expect(mainProbability("6", "def_")).toBeCloseTo(21 / 99)
    const ids = new Set(discStages.flat())
    expect(ids.size).toBe(32)
    expect([...ids].sort()).toEqual(
      scanNames("zzz", "sets")
        .map(([id]) => id)
        .sort(),
    )
  })
  it("draws without replacement and preserves the full initial-line mixture", () => {
    const rows = dropTable()("crit_")
    expect(rows.reduce((s, r) => s + r.p, 0)).toBeCloseTo(1, 10)
    expect(rows.every(r => !r.rolls.crit_ && Object.keys(r.rolls).length === 4)).toBe(true)
    expect(
      rows
        .filter(r => Object.values(r.rolls).reduce((a, b) => a + b, 0) === 9)
        .reduce((s, r) => s + r.p, 0),
    ).toBeCloseTo(0.2, 11)
    const seed = finishDisc("crit_", { hp: 1, def: 1, pen: 1 }, 0)
    expect(seed.filter(r => r.rolls.crit_dmg_).reduce((s, r) => s + r.p, 0)).toBeCloseTo(
      80 / 540,
      11,
    )
    expect(seed.reduce((s, r) => s + r.p, 0)).toBeCloseTo(1, 12)
    const full = finishDisc("def", { hp: 1, pen: 1, crit_: 1, atk: 1 }, 0)
    expect(full).toHaveLength(56)
    expect(full.find(r => r.rolls.crit_ === 6)?.p).toBeCloseTo(1 / 1024, 12)
  })
  it("finds an interior interval, including ties at fixed k", () => {
    const rows = [
      { crit: 0, other: 1750, p: 0.3 },
      { crit: 2000, other: 100, p: 0.5 },
      { crit: 1000, other: 1000, p: 0.2 },
    ]
    const target = { crit: 1000, other: 1000 }
    const hit = peakRarity(rows, target, 0.7)
    expect(hit.probability).toBeCloseTo(0.2)
    expect(hit.k).toBeGreaterThan(0.75)
    expect(hit.k).toBeLessThan(0.9)
    expect(peakRarity(rows, target, 1).probability).toBeCloseTo(0.7)
    expect(peakRarity([{ crit: 0, other: 2000, p: 1 }], target, 1).probability).toBe(1)
  })
  it("applies the set deduction to the target only, and recovers k=1 if a custom pool cannot fill six slots", () => {
    const plan = star()
    const table = dropTable()
    const model = rarityModel(plan, table)
    expect(model.low).toBe(0.7)
    const raw = { crit: 3000, other: 1200 }
    expect(model.peak("34200", "5", "fire_dmg_", raw).rarity).toBeLessThan(
      model.peak("32200", "5", "fire_dmg_", raw).rarity,
    )
    expect(rarityModel({ ...plan, draws: { "34300": 1, "32200": 1 } }, table).low).toBe(1)
    const custom = { ...plan, draws: { "34300": 1450, "32200": 2180 } }
    const floor = rarityModel(custom, table).low
    expect(floor).toBeGreaterThan(0)
    expect(floor).toBeLessThan(1)
    expect(rarityModel({ ...plan, kMin: 0.83 }, table).low).toBe(0.83)
    expect(eligible(plan, "34300", "4", "crit_dmg_")).toBe(false)
    expect(eligible(plan, "34300", "5", "def_")).toBe(false)
    expect(eligible(plan, "34300", "6", "def_")).toBe(true)
    expect(points(plan, { crit_: 1, crit_dmg_: 2, def_: 1, pen: 1, def: 1 })).toEqual({
      crit: 2400,
      other: 1350,
    })
    expect(budget(plan, "32200")).toBeCloseTo((52.7 / 2.4) * 1000, 0)
  })
})

function piece(
  index: number,
  slot: string,
  set: string,
  rolls: InventoryDisc["rolls"],
): InventoryDisc {
  return {
    index,
    slot,
    set,
    main: star().allowed[slot]?.[0] ?? "",
    level: 15,
    owner: null,
    locked: false,
    rolls,
  }
}

it("charges only the remaining CRIT budget and cannot mix different two-piece sets", () => {
  const plan = star()
  const pool = slots.map((slot, i) => piece(i, slot, i < 4 ? "34300" : "32200", { crit_: 6 }))
  pool.push(piece(6, "5", "31500", { def_: 8 }), piece(7, "6", "34200", { def: 20 }))
  const build = allocate([plan], pool).compare(plan)
  expect(build.best.pieces).toEqual([0, 1, 2, 3, 4, 5])
  expect(build.gain("34300", "1", { crit: 9000, other: 0 })).toBe(0)
  expect(build.gain("34300", "1", { crit: 0, other: 1000 })).toBeCloseTo(1.85)
  expect(build.gain("34300", "1", { crit: 1000, other: 1000 })).toBeCloseTo(1.85)
  expect(build.gain("31500", "6", { crit: 0, other: 1000 })).toBeGreaterThan(0)
})

it("reassigns a shared disc when an alternative costs the first Agent less", () => {
  const a = star(),
    b = { ...a, agent: "b", scale: a.scale * 0.9 }
  const pool = [
    piece(0, "1", "34300", { crit_: 6 }),
    { ...piece(1, "1", "34300", { crit_: 5 }), owner: a.agent },
  ]
  const answer = allocate([a, b], pool)
  expect(answer.compare(a).best.pieces).toEqual([1])
  expect(answer.compare(b).best.pieces).toEqual([0])
})

it("compares a Woodpecker drop with Miyabi's full Astral Voice build after moving the pair", () => {
  const plan = activePolicies(defaultSettings).find(p => p.agent === "1091")
  if (!plan) throw new Error("Missing Miyabi plan")
  for (const pair of ["32800", "31400"]) {
    expect(eligible(plan, pair, "1", "hp")).toBe(true)
    expect(eligible(plan, pair, "5", "ice_dmg_")).toBe(true)
    expect(pairAdjustment(plan, pair)).toBe(-500)
  }
  const equipped = slots.map((slot, i) => ({
    ...piece(i, slot, i === 0 || i === 4 ? "32800" : "32700", { crit_dmg_: 4, crit_: 2 }),
    main: ["hp", "atk", "def", "atk_", "ice_dmg_", "atk_"][i] ?? "",
    owner: plan.agent,
  }))
  const pool = [
    ...equipped,
    piece(6, "1", "31000", { crit_dmg_: 3 }),
    piece(7, "3", "31000", { crit_dmg_: 4, crit_: 2 }),
    { ...piece(8, "5", "32700", { crit_dmg_: 3, crit_: 2 }), main: "ice_dmg_" },
  ]
  const build = allocate([plan], pool).compare(plan)
  expect(build.best.pieces).toEqual([0, 1, 2, 3, 4, 5])
  // Replacing slots 1 and 3 also forces a weaker four-piece disc in slot 5.
  expect(build.gain("31000", "1", { crit: 6000, other: 0 })).toBe(0)
  expect(build.gain("31000", "1", { crit: 7000, other: 0 })).toBeCloseTo(0.5 * plan.scale)
})

it("averages both sets, includes misses and compares three versus six materials", () => {
  const { stages, crafts } = rankSources(
    new Map([
      ["34300", [1, 1, 1, 1, 1, 1]],
      ["34400", [2, 2, 2, 2, 2, 2]],
      ["31000", [0, 0, 0, 0, 4, 0]],
    ]),
  )
  expect(stages[0]?.gain).toBeCloseTo(1.5)
  expect(stages[1]?.gain).toBeCloseTo((4 * 0.161) / 2)
  expect(crafts.find(c => c.set === "34300")?.slot).toBeUndefined()
  expect(crafts.find(c => c.set === "31000")?.slot).toBe("5")
  expect(crafts.find(c => c.set === "31000")?.valuePerMaterial).toBeCloseTo(4 / 6)
})

function gear(
  set: string,
  stats: Record<string, number>,
  override: Partial<GameGear> = {},
): GameGear {
  return {
    set,
    slot: "1",
    main: "hp",
    mainValue: null,
    stats: Object.entries(stats).map(([key, value]) => ({ key, value })),
    level: 0,
    rarity: "S",
    locked: false,
    owner: null,
    ownerUnknown: false,
    ...override,
  }
}

it("keeps account-wide discard decisions separate from Agent advice and ignores protected items", () => {
  const weak = gear("34300", { atk: 1, atk_: 1, hp_: 1, anomProf: 1 })
  const pieces = slots.map((slot, i) =>
    gear(
      i < 4 ? "34300" : "32200",
      i === 3
        ? { def_: 5, crit_dmg_: 1, pen: 1, atk: 1 }
        : i === 5
          ? { crit_: 5, pen: 1, atk: 1, hp: 1 }
          : { crit_: 5, crit_dmg_: 1, pen: 1, atk_: 1 },
      { slot, main: star().allowed[slot]?.[0], level: 15 },
    ),
  )
  const seed = gear("31000", { crit_: 1, atk_: 1, crit_dmg_: 1, pen: 1 })
  const request = {
    settings: defaultSettings,
    complete: true,
    attendant: false,
    gear: [
      weak,
      { ...weak, locked: true },
      { ...weak, owner: "1601" },
      { ...weak, ownerUnknown: true },
      { ...weak, level: 1 },
      { ...weak, set: "34400" },
      seed,
      ...pieces,
    ],
  }
  const report = analyzeDiscs(request)
  expect(report.discard).toEqual([0])
  expect(report.outside).toEqual([5])
  expect(report.agents["1601"]?.slots).toBe(6)
  expect(report.agents["1581"]?.upgrades).toHaveLength(0)
  const shared = report.all.upgrades.find(r => r.index === 6)
  const gains = Object.values(report.agents).map(
    a => a.upgrades.find(r => r.index === 6)?.gain ?? 0,
  )
  expect(shared?.gain).toBeCloseTo(Math.max(...gains))
  expect(shared?.gain).toBeLessThan(gains.reduce((a, b) => a + b, 0))
  const scaled = analyzeDiscs({
    ...request,
    complete: false,
    settings: {
      draws: {},
      agents: { "1431": { lambda: 0.25, damage: 3.7 }, "1091": { lambda: 0, damage: 1.85 } },
    },
  })
  expect(scaled.agents["1091"]).toBeUndefined()
  expect(scaled.agents["1431"]?.upgrades[0]?.gain).toBeCloseTo(
    (report.agents["1431"]?.upgrades[0]?.gain ?? 0) / 2,
  )
  expect(scaled.discard).toHaveLength(0)
  expect(scaled.outside).toHaveLength(0)
})

it("chooses a shared disc's recipient after rolling when different substats favor different Agents", () => {
  const stats = { crit_: 1, def_: 1, atk_: 1, pen: 1 }
  const off = { lambda: 0, damage: 1.85 }
  const report = analyzeDiscs({
    gear: [gear("31000", stats)],
    complete: true,
    attendant: false,
    settings: { agents: { "1431": off, "1581": off }, draws: {} },
  })
  const individual = Object.values(report.agents).map(a => a.upgrades[0]?.gain ?? 0)
  let expected = 0
  for (const { rolls: r, p } of finishDisc("hp", stats, 0)) {
    const sunbringer = (r.crit_ ?? 0) + 0.7 * (r.def_ ?? 0) + 0.4 * (r.pen ?? 0) - 0.42
    const miyabi = (r.crit_ ?? 0) + 0.85 * (r.atk_ ?? 0) + 0.3 * (r.pen ?? 0)
    expected += p * Math.max(sunbringer, miyabi) * 1.85
  }
  const joint = report.all.upgrades[0]?.gain ?? 0
  expect(joint).toBeCloseTo(expected, 10)
  expect(joint).toBeGreaterThan(Math.max(...individual))
  expect(joint).toBeLessThan(individual.reduce((a, b) => a + b, 0))
  const stageGain = (advice: typeof report.all) =>
    advice.stages.find(s => s.sets[0] === "31000")?.gain ?? 0
  const personal = Object.values(report.agents).map(stageGain)
  expect(stageGain(report.all)).toBeGreaterThan(Math.max(...personal))
  expect(stageGain(report.all)).toBeLessThan(personal.reduce((a, b) => a + b, 0))
})
