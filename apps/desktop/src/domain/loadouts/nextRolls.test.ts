// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { builds } from "@/domain/gameBuilds"
import { flower, profile } from "./fixtures/artifacts"
import { ceiling, forecast, nextRolls } from "./score"

const { weights } = profile
const tiers: Record<string, number[]> = builds.substatRolls["5"]
const seed = {
  ...flower,
  guid: "first",
  level: 0,
  rolls: "03142434",
  substats: [
    { key: "critRate_", value: 3.5 },
    { key: "critDMG_", value: 7.77 },
    { key: "atk_", value: 5.83 },
    { key: "eleMas", value: 23.31 },
  ],
}
it("prepares all sixteen outcomes, including exact tier values and partial levels", () => {
  const target = 37
  const prepared = nextRolls(seed, weights, target)
  expect(prepared?.count).toBe(16)
  let n = 0
  for (const [i, stat] of seed.substats.entries()) {
    for (const [step, amount] of (tiers[stat.key] ?? []).entries()) {
      const raised = {
        ...seed,
        level: 5,
        rolls: seed.rolls + i + (step + 1),
        substats: seed.substats.with(i, { ...stat, value: stat.value + amount }),
      }
      const hit = prepared?.find(raised, weights, target)
      const actual = forecast(raised, weights, target)
      if (!actual || !hit) throw new Error("missing precomputed result")
      for (const key of ["best", "expected", "chance", "gain"] as const)
        expect(hit[key]).toBeCloseTo(actual[key], 10)
      expect(ceiling(raised, weights)).toBeCloseTo(actual.best, 10)
      expect(prepared?.find({ ...raised, level: 8 }, weights, target)).toBeUndefined()
      expect(prepared?.find({ ...raised, guid: "other" }, weights, target)).toBeUndefined()
      expect(prepared?.find(raised, weights, target + 1)).toBeUndefined()
      expect(prepared?.find(raised, { ...weights, atk_: 30 }, target)).toBeUndefined()
      n++
    }
  }
  expect(n).toBe(16)
})
it("activates the fourth line once, using its known tier when available", () => {
  const three = { ...seed, rolls: "031424", level: 2, substats: seed.substats.slice(0, 3) }
  const known = { ...three, unactivatedSubstats: seed.substats.slice(3) }
  expect(nextRolls(known, weights, 32)?.count).toBe(1)
  expect(nextRolls(three, weights, 32)?.count).toBe(24)
  for (const start of [three, known]) {
    const next = { ...seed, level: 4 }
    const hit = nextRolls(start, weights, 32)?.find(next, weights, 32)
    expect(hit?.expected).toBeCloseTo(forecast(next, weights, 32)?.expected ?? 0, 9)
    expect(ceiling(start, weights)).toBeCloseTo(forecast(start, weights, 32)?.best ?? 0, 9)
  }
  expect(nextRolls(flower, weights, 0)).toBeUndefined()
})
