// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { discardRadar, equivalent } from "./discard"
import { flower, profile } from "./fixtures/artifacts"
import { pieceScore } from "./score"
import { type Engine, ysinPiece, ysinWeights } from "./ysin"

const curve = [
  { score: 0, draws: 10 },
  { score: 25, draws: 100 },
  { score: 30, draws: 1000 },
  { score: 55, draws: 20000 },
  { score: 80, draws: 1000000 },
]
const seed = {
  ...flower,
  level: 0,
  rolls: undefined,
  substats: [
    { key: "def", value: 16 },
    { key: "atk", value: 16 },
    { key: "def_", value: 5.1 },
    { key: "hp_", value: 5.8 },
  ],
}
const setting = { ...profile, weights: { critRate_: 100, critDMG_: 100 } }
const input = {
  artifacts: [seed, flower],
  settings: { overrides: { Test: setting }, team: [] },
  characters: ["Test"],
  borrow: false,
}

it("divides the rarity of off-set pieces by ten and converts back on the same score curve", () => {
  const on = equivalent(curve, 30, false)
  const off = equivalent(curve, 30, true)
  expect(on?.adjusted).toBe(30)
  expect(on?.draws).toBe(1000)
  expect(off?.draws).toBe(100)
  expect(off?.adjusted).toBeCloseTo(25)
  expect(equivalent(curve, 99, true)).toBeUndefined()
})
it("checks all owned users, blocks protected pieces, and keeps rare and uncertain candidates", () => {
  const report = discardRadar(
    {
      ...input,
      artifacts: [
        seed,
        flower,
        { ...seed, lock: true },
        { ...seed, location: "Test" },
        { ...seed, level: 1 },
        { ...seed, astralMark: true },
        { ...seed, elixirCrafted: true },
        { ...seed, rarity: 4 },
        { ...seed, substats: seed.substats.slice(0, 2) },
        { ...seed, setKey: "Other" },
      ],
    },
    () => curve,
  )
  expect(report.count).toBe(2)
  expect(report.rows.map(r => r.state)).toEqual([
    "discard",
    "protected",
    "protected",
    "protected",
    "protected",
    "protected",
    "protected",
    "review",
    "review",
    "discard",
  ])
  expect(report.rows.at(-1)?.rating?.off).toBe(true)
  const other = { ...profile, weights: { def_: 100 } }
  const owned = discardRadar(
    {
      ...input,
      characters: ["Test", "Another"],
      settings: { ...input.settings, overrides: { Test: setting, Another: other } },
    },
    () => curve,
  )
  expect(owned.rows[0]?.state).toBe("keep")
  expect(owned.rows[0]?.rating?.character).toBe("Another")
  expect(owned.rows[0]?.users).toBe(2)
  expect(discardRadar({ ...input, artifacts: [seed] }, () => curve).count).toBe(0)
  expect(discardRadar({ ...input, characters: [] }, () => curve).count).toBe(0)
  expect(discardRadar({ ...input, characters: ["Test", "Unknown"] }, () => curve).count).toBe(0)
  expect(discardRadar(input, () => undefined).count).toBe(0)
})
it("withholds a verdict on impossible starting rolls and incomplete +20 references", () => {
  const artifacts = [
    { ...seed, substats: seed.substats.with(0, { key: "def", value: 44 }) },
    {
      ...seed,
      substats: seed.substats.slice(0, 3),
      unactivatedSubstats: [{ key: "hp_", value: 7.5 }],
    },
    flower,
  ]
  expect(discardRadar({ ...input, artifacts }, () => curve).reviewed).toBe(2)
  const rival = { ...flower, substats: flower.substats.slice(0, 3) }
  expect(discardRadar({ ...input, artifacts: [seed, rival] }, () => curve).count).toBe(0)
})

it("groups every piece once per set and once per slot, including protected items with a use", () => {
  const useful = { ...seed, substats: seed.substats.with(0, { key: "critRate_", value: 3.5 }) }
  const artifacts = [
    seed,
    flower,
    { ...useful, setKey: "B", lock: true },
    {
      ...useful,
      setKey: "B",
      slotKey: "plume" as const,
      mainStatKey: "atk",
      substats: useful.substats.with(1, { key: "hp", value: 209 }),
    },
    { ...seed, rarity: 3 },
  ]
  const result = discardRadar({ ...input, artifacts }, () => curve)
  expect(result.rows[2]?.state).toBe("protected")
  expect(result.rows[2]?.use).toBe("loose")
  expect(result.bySet.get("A")).toEqual({ total: 3, discard: 1, onSet: 1, loose: 0 })
  expect(result.bySet.get("B")).toEqual({ total: 2, discard: 0, onSet: 0, loose: 2 })
  expect(result.bySlot.get("flower")).toEqual({ total: 4, discard: 1, onSet: 1, loose: 1 })
  expect(result.bySlot.get("plume")).toEqual({ total: 1, discard: 0, onSet: 0, loose: 1 })
})

it("counts a piece usable both ways only on-set regardless of roster order or higher off-set score", () => {
  const loose = { ...profile, sets: ["B"], weights: { def_: 100 } }
  const onSet = { ...profile, weights: { def_: 10 } }
  for (const characters of [
    ["Test", "Another"],
    ["Another", "Test"],
  ]) {
    const result = discardRadar(
      {
        ...input,
        characters,
        settings: { team: [], overrides: { Test: onSet, Another: loose } },
        artifacts: [seed],
      },
      () => curve,
    )
    expect(result.rows[0]?.rating?.character).toBe("Test")
    expect(result.bySet.get("A")).toEqual({ total: 1, discard: 0, onSet: 1, loose: 0 })
  }
})
it("protects a rare peak even when it cannot beat a finished item, and does not break a set for an off-set rival", () => {
  const weak = { ...seed, substats: seed.substats.with(0, { key: "atk_", value: 4.1 }) }
  const source = {
    ...input,
    artifacts: [weak, flower],
    settings: {
      ...input.settings,
      overrides: { Test: { ...setting, weights: { ...setting.weights, atk_: 20 } } },
    },
  }
  expect(discardRadar(source, () => curve).rows[0]?.state).toBe("discard")
  const rare = curve.map(p => ({ ...p, draws: p.score > 0 ? p.draws * 20 : p.draws }))
  expect(discardRadar(source, () => rare).rows[0]?.state).toBe("keep")
  expect(
    discardRadar({ ...source, artifacts: [weak, { ...flower, setKey: "B" }] }, () => curve).count,
  ).toBe(0)
})
const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]
it.skipIf(!local)("matches the local Ysin drop frequency for the same finished score", async () => {
  if (!local) throw new Error("missing local engine")
  const engine = await local()
  const tables = engine.rarityTables()
  for (const item of [
    flower,
    { ...flower, slotKey: "goblet" as const, mainStatKey: "cryo_dmg_" },
  ]) {
    const piece = ysinPiece(item)
    const weights = ysinWeights(profile.weights)
    const table = tables(piece, weights)
    const expected = engine.finalRarity(piece, weights)
    if (!table || !expected) throw new Error("missing distribution")
    const actual = equivalent(table, pieceScore(item, profile.weights), false)
    expect((actual?.draws ?? 0) / expected).toBeCloseTo(1, 6)
  }
})

it("respects the Optimizer's manual keep marks", () => {
  const item = { ...seed, guid: "keep" }
  const data = { ...input, artifacts: [item, flower] }
  expect(discardRadar(data, () => curve).count).toBe(1)
  // The analysis worker receives a JSON round trip of the study.
  const study = JSON.stringify({ ...data, kept: ["keep"] })
  const marked = discardRadar(JSON.parse(study), () => curve)
  expect(marked.count).toBe(0)
  expect(marked.rows[0]?.state).toBe("protected")
})
