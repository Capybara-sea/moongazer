// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { SLOTS } from "@/domain/good"
import { searchDamage } from "./damageSearch"
import { flower, piece, profile } from "./fixtures/artifacts"
import { alternatives, fitsSet, optimize, replacementPieces } from "./optimize"
import { defaultProfile, presetFor, profileFor, readSettings, scoreMain } from "./profiles"
import { expectedScore, forecast, pieceScore, rankedScore, totalScore } from "./score"
import { damageCandidates, damageInput, type Engine, ysinPiece, ysinWeights } from "./ysin"

const options = { borrow: false, maxLevel: true }

const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]
describe.skipIf(!local)("local Ysin integration", () => {
  it("matches Ysin scoring and produces finite rarity and reroll distributions", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const input = ysinPiece(flower)
    const weights = ysinWeights(profile.weights)
    expect(engine.score(input, weights)).toBeCloseTo(pieceScore(flower, profile.weights), 8)
    expect(engine.rarity(input, weights)).toBeGreaterThan(1)
    expect(engine.finalRarity(input, weights)).toBeGreaterThan(1)
    let last = 0
    for (const guarantee of [2, 3, 4]) {
      const result = engine.reroll(input, weights, guarantee)
      if (!result) throw new Error("missing distribution")
      expect(result.chance).toBeGreaterThanOrEqual(0)
      expect(result.chance).toBeLessThanOrEqual(1)
      expect(result.expected).toBeGreaterThanOrEqual(last)
      expect(result.gain).toBeGreaterThanOrEqual(0)
      last = result.expected
    }
  })
  it("matches Odette's Ysin weights and includes a pending fourth stat only in projections", async () => {
    const preset = presetFor("Odette")
    if (!local || !preset) throw new Error("missing local preset")
    const { weights, mains } = defaultProfile("Odette")
    expect(mains).toEqual({ sands: "", goblet: "", circlet: "" })
    expect(weights).toEqual({ critRate_: 100, critDMG_: 100, atk_: 70, eleMas: 40 })
    expect(preset.mains).toEqual({ sands: "atk_", goblet: "atk_", circlet: "critRate_" })
    const engine = await local()
    const piece = {
      ...flower,
      rolls: undefined,
      level: 0,
      substats: [
        { key: "critRate_", value: 3.89 },
        { key: "critDMG_", value: 7.77 },
        { key: "atk_", value: 5.83 },
      ],
      unactivatedSubstats: [{ key: "eleMas", value: 23.31 }],
    }
    const current = engine.score(ysinPiece(piece), ysinWeights(weights))
    expect(current).toBeCloseTo((2700 * 6.6) / 850, 8)
    expect(pieceScore(piece, weights)).toBeCloseTo(current, 8)
    const after = {
      ...piece,
      level: 4,
      substats: [...piece.substats, ...piece.unactivatedSubstats],
      unactivatedSubstats: [],
    }
    const expected = engine.score(ysinPiece(after), ysinWeights(weights)) + 3.1 * 6.6
    for (const item of [piece, after]) {
      expect(expectedScore(item, weights)).toBeCloseTo(expected, 8)
      expect(forecast(item, weights, 0)?.expected).toBeCloseTo(expected, 8)
    }
    const full = { ...after, level: 20 }
    expect(expectedScore(full, weights)).toBeCloseTo(
      engine.score(ysinPiece(full), ysinWeights(weights)),
      8,
    )
  })
  it("only estimates the rarity of a complete max-level five-star build", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const weights = ysinWeights(profile.weights)
    const pieces = SLOTS.map(slot => piece(slot, "A", 23.31))
    const input = pieces.map(ysinPiece)
    expect(engine.buildRarity(input, weights)).toBeGreaterThan(0)
    expect(engine.buildRarity(input.slice(1), weights)).toBeNull()
    expect(engine.buildRarity(input, {})).toBeNull()
    for (const change of [{ level: 19 }, { rarity: 4, level: 16 }]) {
      const group = [ysinPiece({ ...flower, ...change }), ...input.slice(1)]
      expect(engine.buildRarity(group, weights)).toBeNull()
    }
  })
  it("keeps only explicit main stat requirements when loading preferences", () => {
    const key = "KamisatoAyaka"
    const settings = readSettings({ overrides: { [key]: { mains: { goblet: "cryo_dmg_" } } } })
    const locked = profileFor(key, settings)
    expect(locked.mains).toEqual({ sands: "", goblet: "cryo_dmg_", circlet: "" })
    const auto = defaultProfile(key)
    const atk = { ...piece("goblet"), mainStatKey: "atk_" }
    const pyro = { ...piece("goblet", "A", 38.85), mainStatKey: "pyro_dmg_" }
    expect(scoreMain(atk, auto)).toBe("alternate")
    expect(scoreMain(atk, locked)).toBe("excluded")
    expect(scoreMain(pyro, auto)).toBe("fallback")
    const rest = SLOTS.filter(slot => slot !== "goblet").map(slot => piece(slot))
    const target = { ...auto, sets: ["A"] }
    const bag = [...rest, pyro, atk]
    expect(optimize(bag, [target], options)?.[0]?.includes(atk)).toBe(true)
    expect(optimize([...rest, pyro], [target], options)?.[0]?.includes(pyro)).toBe(true)
    expect(optimize(bag, [locked], options)).toBeUndefined()
  })
  it("evaluates a real rotation repeatedly without sharing mutated state", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const key = "KamisatoAyaka"
    const character = {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    }
    const weapon = {
      key: "MistsplitterReforged",
      level: 90,
      ascension: 6,
      location: key,
      lock: false,
      refinement: 1,
    }
    const preset = { ...profile, key, sets: ["BlizzardStrayer"] }
    const equipped = SLOTS.map(slot => ({ ...piece(slot, "BlizzardStrayer"), location: key }))
    const input = damageInput(character, weapon, equipped)
    const search = damageCandidates(
      character,
      weapon,
      [...equipped, { ...flower, setKey: "BlizzardStrayer" }],
      preset,
      options,
    )
    if (!input || !search) throw new Error("missing data")
    expect(input.artifactData.activeSetIds).toHaveLength(2)
    const before = await engine.damage(input)
    const result = await searchDamage(search, engine.evaluate)
    expect(before).toBeGreaterThan(0)
    expect(result.indices[0]).toBe(5)
    expect(await engine.damage(input)).toBe(before)
  })

  it("finds a lower-scoring non-preset goblet beyond the first six by rotation damage", async () => {
    if (!local) throw new Error("missing engine")
    const engine = await local()
    const key = "KamisatoAyaka"
    const character = {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    }
    const weapon = {
      key: "MistsplitterReforged",
      location: key,
      level: 90,
      ascension: 6,
      lock: false,
      refinement: 1,
    }
    const set = "BlizzardStrayer"
    const target = { ...defaultProfile(key), sets: [set] }
    const fixed = SLOTS.filter(slot => slot !== "goblet").map(slot => piece(slot, set))
    const pyro = Array.from({ length: 8 }, (_, i) => ({
      ...piece("goblet", set, 10.88 + i * 0.78),
      mainStatKey: "pyro_dmg_",
    }))
    const atk = { ...piece("goblet", set), mainStatKey: "atk_" }
    const bag = [
      ...fixed,
      ...pyro,
      atk,
      { ...piece("goblet", set), location: "Other" },
      { ...piece("goblet", set), level: 16 },
    ]
    expect(pyro.every(p => rankedScore(p, target) > rankedScore(atk, target))).toBe(true)
    const search = damageCandidates(character, weapon, bag, target, options)
    if (!search) throw new Error("missing rotation")
    expect(search.slots[SLOTS.indexOf("goblet")]).toHaveLength(9)
    const result = await searchDamage(search, engine.evaluate)
    expect(result.tested).toBe(9)
    expect(result.indices).toContain(bag.indexOf(atk))
    expect(result.rotation).toBeTruthy()
    const chosen = [...fixed, atk]
    expect(replacementPieces(bag, chosen, target, "goblet", options)).toHaveLength(8)
    const changed = { ...target, weights: { def_: 100 } }
    expect(damageCandidates(character, weapon, bag, changed, options)).toEqual(search)
    const locked = { ...target, mains: { ...target.mains, goblet: "cryo_dmg_" } }
    const slot = SLOTS.indexOf("goblet")
    expect(damageCandidates(character, weapon, bag, locked, options)?.slots[slot]).toHaveLength(0)
    const relaxed = { borrow: true, maxLevel: false }
    expect(damageCandidates(character, weapon, bag, locked, relaxed)?.slots[slot]).toHaveLength(2)
  })
})

describe("roll scoring", () => {
  it("uses Ysin's integer steps, once-per-build adjustment and separate off-set ranking", () => {
    expect(pieceScore(flower, profile.weights)).toBeCloseTo(47.36470588)
    expect(rankedScore({ ...flower, setKey: "B" }, profile)).toBeCloseTo(47.36470588 * 0.95)
    expect(totalScore([flower], profile.weights)).toBeCloseTo(47.36470588 + 62.2 - 6 * 0.7 * 6.6)
    const input = ysinPiece(flower)
    expect(input.appendPropIdList.join(",")).toBe(
      "501203,501224,501064,501244,501203,501203,501224,501064,501244",
    )
    expect(input.finalLength).toBe(9)
  })
  it("rejects an incomplete or inconsistent roll history", () => {
    expect(ysinPiece({ ...flower, totalRolls: 8 }).finalLength).toBeUndefined()
    for (const rolls of [
      undefined,
      "03031324",
      "0314243403",
      "051424340303142434",
      "031424340103142434",
    ]) {
      expect(ysinPiece({ ...flower, rolls }).finalLength).toBeUndefined()
    }
  })
  it("uses the revealed fourth stat and conserves probability without one", () => {
    const start = {
      ...flower,
      level: 0,
      rolls: "031424",
      substats: [
        { key: "critRate_", value: 3.5 },
        { key: "critDMG_", value: 7.77 },
        { key: "atk_", value: 5.83 },
      ],
    }
    const revealed = { ...start, unactivatedSubstats: [{ key: "eleMas", value: 23.31 }] }
    expect(ysinPiece(revealed).finalLength).toBe(8)
    expect(ysinPiece(start).finalLength).toBeUndefined()
    for (const item of [start, revealed, flower, { ...flower, level: 16, rolls: undefined }]) {
      const predicted = forecast(item, profile.weights, -1)
      expect(predicted?.chance).toBeCloseTo(1, 9)
      expect(predicted?.expected).toBeCloseTo(expectedScore(item, profile.weights), 8)
      expect(forecast(item, profile.weights, 500)?.chance).toBe(0)
    }
    expect(forecast(flower, profile.weights, pieceScore(flower, profile.weights))?.chance).toBe(0)
  })
})

describe("slot assignment", () => {
  it("keeps an off-set piece, respects another character's equipment and rejects wrong main stats", () => {
    const bag = SLOTS.map(slot => piece(slot))
    const good = piece("flower", "B", 23.31)
    const weaker = piece("plume", "B", 15.54)
    const taken = { ...piece("flower", "A", 31.08), location: "Other" }
    const wrong = { ...piece("sands", "A", 31.08), mainStatKey: "def_" }
    const inventory = [...bag, good, weaker, taken, wrong]
    const chosen = optimize(inventory, [profile], options)?.[0] ?? []
    expect(chosen.length).toBe(5)
    expect(chosen.includes(good)).toBe(true)
    expect(chosen.includes(weaker) || chosen.includes(taken) || chosen.includes(wrong)).toBe(false)
    expect(alternatives(inventory, chosen, profile, "plume", options).length).toBe(0)
    expect(optimize(inventory, [profile], { ...options, borrow: true })?.[0]?.includes(taken)).toBe(
      true,
    )
  })
  it("resolves a contested piece by total team gain, even if the first member prefers it", () => {
    const common = piece("flower", "A", 23.31)
    const other = { ...piece(), substats: [{ key: "atk_", value: 17.49 }] }
    const bag = [common, other, ...SLOTS.slice(1).flatMap(slot => [piece(slot), piece(slot)])]
    const team = [profile, { ...profile, key: "Second", weights: { critDMG_: 100 } }]
    const chosen = optimize(bag, team, options)
    expect(chosen?.[1]?.[0] === common).toBe(true)
    expect(new Set(chosen?.flat()).size).toBe(10)
    expect(optimize(bag.slice(1), team, options)).toBeUndefined()
    expect(optimize(bag, [profile, profile], options)).toBeUndefined()
  })
  it("supports two separate two-piece bonuses", () => {
    const mixed = { ...profile, sets: ["A", "B"] }
    const bag = SLOTS.flatMap(slot => [
      piece(slot),
      piece(slot, "B", 5.44),
      piece(slot, "C", 15.54),
    ])
    const result = optimize(bag, [mixed], options)?.[0] ?? []
    expect(fitsSet(result, mixed)).toBe(true)
    expect(result.filter(a => a.setKey === "C").length).toBe(1)
  })
})
