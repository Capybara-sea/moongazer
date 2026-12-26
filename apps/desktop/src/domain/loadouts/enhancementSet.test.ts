// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { type Artifact, SLOTS, type SlotKey } from "@/domain/good"
import {
  candidateCounts,
  enhancementSet,
  selectUpgrade,
  slotGains,
  unrankedProjection,
  upgrades,
} from "./enhancement"
import { flower, piece, profile } from "./fixtures/artifacts"
import type { Settings } from "./profiles"
import { forecast, pieceScore } from "./score"

const character = "Test"
const defaults: Settings = { overrides: {}, team: [] }
function target(...sets: string[]): Settings {
  return { team: [], overrides: { [character]: { ...profile, sets } } }
}
function worn(sets: string[]) {
  return SLOTS.map((slot, i) => ({ ...piece(slot, sets[i]), location: character }))
}
function seed(slot: SlotKey, set: string): Artifact {
  return { ...piece(slot, set), level: 0, substats: flower.substats }
}
function rank(artifacts: Artifact[], settings: Settings = defaults) {
  return upgrades({ artifacts, characters: [character], settings, borrow: false })
}

it("protects the equipped four-piece bonus in every slot except the off-set slot", () => {
  for (const free of SLOTS) {
    const build = worn(SLOTS.map(slot => (slot === free ? "B" : "A")))
    const rows = rank([...build, ...SLOTS.map(slot => seed(slot, "C"))])
    expect(candidateCounts(rows)).toMatchObject({ total: 1, offSet: 1 })
    expect(selectUpgrade(rows, { character }).best?.slot).toBe(free)
    expect([...slotGains(rows, character).keys()]).toEqual([free])
  }
})

it("does not use an incompatible +20 piece as the benchmark for a legal replacement", () => {
  const build = worn(["A", "A", "A", "B", "A"])
  const bag = [...build, seed("flower", "A"), piece("flower", "C", 77.7)]
  const focus = { character, slot: "flower" as const }
  const { best } = selectUpgrade(rank(bag), focus)
  expect(best?.baseline).toBe("worn")
  expect(best?.index).toBe(5)
  const allowed = selectUpgrade(rank([...bag, piece("flower", "A", 15.54)]), focus)
  expect(allowed.best?.baseline).toBe("available")
})

it("allows any one slot to become the off-set slot when all five match", () => {
  const build = worn(["A", "A", "A", "A", "A"])
  const rows = rank([...build, ...SLOTS.map(slot => seed(slot, "B"))])
  expect(candidateCounts(rows)).toMatchObject({ total: 5, offSet: 5 })
})

it("respects manual four-piece, two-pair and unrestricted settings", () => {
  const build = worn(["A", "A", "A", "B", "C"])
  const bag = [...build, seed("goblet", "A"), seed("flower", "B"), seed("plume", "C")]
  expect(rank(bag, target("A")).map(row => row.index)).toEqual([5])
  expect(rank(bag, target("A", "B")).map(row => row.index)).toEqual([6])
  expect(rank(bag, target())).toHaveLength(3)
  const complete = worn(["A", "A", "A", "A", "B"])
  expect(enhancementSet(complete, character, target("B")).fits(piece("flower", "A"))).toBe(false)
  expect(enhancementSet(complete, character, target()).fits(piece("flower", "B"))).toBe(true)
})

it("counts empty slots once and does not borrow sets from another character", () => {
  const build = worn(["A", "A", "B", "C", "A"]).slice(0, 3)
  const other = { ...piece("circlet", "A"), location: "Other" }
  const set = enhancementSet([...build, other], character, target("A"))
  expect(set.fits(piece("goblet", "C"))).toBe(false)
  expect(set.fits(piece("goblet", "A"))).toBe(true)
  expect(set.fits(piece("sands", "C"))).toBe(true)
})

it("moves the off-set slot and charges the cost of the best available on-set replacement", () => {
  const build = worn(["A", "A", "A", "B", "A"])
  const cup = { ...piece("goblet", "B", 31.08), location: character }
  build[3] = cup
  const replacement = piece("goblet", "A", 15.54)
  const spare = seed("sands", "C")
  const bag = [...build, spare, piece("goblet", "A"), replacement]
  const [row] = rank(bag, target("A"))
  if (!row) throw new Error("missing paired suggestion")
  expect(row.companion?.slot).toBe("goblet")
  expect(row.companion?.index).toBe(7)
  const cost = pieceScore(cup, profile.weights) - pieceScore(replacement, profile.weights)
  const base = pieceScore(piece("sands"), profile.weights) + cost
  expect(row.base).toBeCloseTo(base)
  const forecasted = forecast(spare, profile.weights, base)
  if (!forecasted) throw new Error("missing forecast")
  expect(row.chance).toBeCloseTo(forecasted.chance)
  expect(row.gain).toBeCloseTo(forecasted.gain - Math.max(0, row.current - base))
  const later = unrankedProjection(spare, bag, enhancementSet(bag, character, target("A")))
  expect(later?.base).toBeCloseTo(base)
  expect(later?.chance).toBeCloseTo(row.chance)
  const rival = piece("sands", "C", 38.85)
  const [held] = rank([...bag, rival], target("A"))
  expect(held?.base).toBeCloseTo(pieceScore(rival, profile.weights))
  expect(held?.baseline).toBe("available")
  const [direct] = rank([...bag, piece("sands", "A", 31.08)], target("A"))
  expect(direct?.base).toBeCloseTo(pieceScore(piece("sands", "A", 31.08), profile.weights) + cost)
})

it("frees the strongest off-set piece when the upgrade completes the four-piece set", () => {
  const build = worn(["A", "A", "A", "B", "A"])
  const cup = { ...piece("goblet", "B", 38.85), location: character }
  build[3] = cup
  const sand = piece("sands", "C", 31.08)
  const on = piece("sands", "A", 15.54)
  const bag = [...build, seed("goblet", "A"), piece("flower", "C", 15.54), sand, on]
  const [row] = rank(bag, target("A"))
  const improvement = pieceScore(sand, profile.weights) - pieceScore(on, profile.weights)
  expect(row?.companion?.slot).toBe("sands")
  expect(row?.companion?.delta).toBeCloseTo(improvement)
  expect(row?.base).toBeCloseTo(pieceScore(cup, profile.weights) - improvement)
  const better = piece("sands", "A", 38.85)
  expect(rank([...bag, better], target("A"))[0]?.companion?.slot).toBe("flower")
})

it("requires a compatible finished companion and honors the borrow and set filters", () => {
  const build = worn(["A", "A", "A", "B", "A"])
  const bag = [...build, seed("flower", "C")]
  const cup = piece("goblet", "A")
  const borrowed = { ...cup, location: "Other" }
  for (const bad of [
    borrowed,
    { ...cup, level: 16 },
    { ...cup, rarity: 4 },
    { ...cup, mainStatKey: "atk_" },
    piece("goblet", "B"),
    piece("plume", "A"),
  ]) {
    expect(rank([...bag, bad], target("A")).some(row => row.index === 5)).toBe(false)
  }
  const artifacts = [...bag, borrowed]
  const input = { artifacts, characters: [character], borrow: true }
  expect(upgrades({ ...input, settings: target("A") })[0]?.companion?.index).toBe(6)
  expect(upgrades({ ...input, settings: target("B") })).toHaveLength(0)
  expect(upgrades({ ...input, settings: target("A", "B") })).toHaveLength(0)
  expect(upgrades({ ...input, settings: target() })[0]?.companion).toBeUndefined()
})
