// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { SLOTS } from "@/domain/good"
import { type DamageSearch, searchDamage } from "./damageSearch"
import { piece } from "./fixtures/artifacts"
import { defaultProfile } from "./profiles"
import { damageCandidates, damageInput, type Engine } from "./ysin"

function inventory(size: number): DamageSearch {
  return {
    kind: "search",
    required: 0,
    base: {
      avatarId: "Test",
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
      rotation: undefined,
      weapon: { itemId: "Sample", level: 90, ascension: 6, refinement: 1 },
    },
    slots: SLOTS.map((slot, i) =>
      Array.from({ length: size }, (_, j) => ({
        slot,
        group: -1,
        index: i * size + j,
        set: String(j),
        worn: j === 0,
        preferred: false,
        main: { type: "main", value: 1 },
        subs: { power: j === 0 ? 10 + i : 1, code: j * 10 ** i },
      })),
    ),
  }
}

function hit(expected: number, rotation = "First") {
  return { expected, rotation, attack: 1000, recharge: 100 }
}

it("finds a different four-piece bonus and moves the off-set slot even in a large pool", async () => {
  const search = inventory(6)
  const result = await searchDamage(search, async ({ rotation, artifactData }) => {
    if (rotation && rotation !== "First") throw new Error("rotation changed")
    const { activeSetIds, totalSubStats } = artifactData
    const bonus = activeSetIds.includes("211") ? 100 : activeSetIds.includes("201") ? 40 : 0
    return hit(bonus + (totalSubStats.power ?? 0))
  })
  expect(result.indices).toEqual([1, 7, 13, 19, 24])
  expect(result.rotation).toBe("First")
  expect(result.total).toBe(6 ** 5)
  expect(result.tested).toBeLessThan(6 ** 5)
  expect(result.leaders?.length).toBe(3)
  expect(result.leaders?.[0]?.damage).toBe(118)
})

it("visits two-pair sets across four different slots and scores a mixed build without a bonus", async () => {
  const search = inventory(6)
  const result = await searchDamage(search, async ({ artifactData: { activeSetIds } }) =>
    hit(activeSetIds.includes("210") && activeSetIds.includes("220") ? 300 : 100),
  )
  const sets = result.indices.map(i => i % 6)
  expect(sets.filter(n => n === 1).length).toBeGreaterThanOrEqual(2)
  expect(sets.filter(n => n === 2).length).toBeGreaterThanOrEqual(2)
  const rainbow = inventory(3)
  for (const [i, slot] of rainbow.slots.entries()) {
    for (const item of slot) item.set = String(i)
  }
  const mixed = await searchDamage(
    rainbow,
    async ({ artifactData: { activeSetIds, totalSubStats } }) =>
      hit(!activeSetIds.length && totalSubStats.code === 12020 ? 500 : 1),
  )
  expect(mixed.tested).toBe(243)
  expect(mixed.indices.map(i => i % 3)).toEqual([0, 2, 0, 2, 1])
})

it("checks every combination once, starting with the quick winner and reporting progress", async () => {
  const search = inventory(5)
  const measure: Engine["evaluate"] = async ({ artifactData }) =>
    hit(artifactData.totalSubStats.code === 43214 ? 1000 : 1)
  const quick = await searchDamage(search, measure)
  expect(quick.leaders?.[0]?.damage).toBe(1)
  const seen = new Set<number>()
  const progress: number[] = []
  let clock = 0
  const timer = vi.spyOn(performance, "now").mockImplementation(() => clock)
  try {
    const result = await searchDamage(
      { ...search, verifyFrom: quick.indices, base: { ...search.base, rotation: quick.rotation } },
      async input => {
        clock++
        const code = input.artifactData.totalSubStats.code
        if (code === undefined || input.rotation !== "First") throw new Error("missing input")
        seen.add(code)
        return measure(input)
      },
      partial => {
        if (partial.checking) progress.push(partial.tested)
      },
    )
    expect([...seen][0]).toBe(0)
    expect(progress.length).toBeGreaterThan(0)
    expect(result.checking).toBe(false)
    expect(result.indices.map(i => i % 5)).toEqual([4, 1, 2, 3, 4])
    expect(result.tested).toBe(5 ** 5)
    expect(result.total).toBe(seen.size)
    expect(result.leaders?.[0]?.damage).toBe(1000)
  } finally {
    timer.mockRestore()
  }
})

it("does not rank missing damage or another rotation as verified", async () => {
  const search = inventory(2)
  const result = await searchDamage(search, async ({ artifactData }) => {
    const code = artifactData.totalSubStats.code
    if (code === 1) return null
    if (code === 10) return hit(100, "Other")
    return hit(50)
  })
  expect(result.unavailable).toBe(2)
  expect(result.leaders?.[0]?.damage).toBe(50)
  expect(result.indices).toEqual([0, 2, 4, 6, 8])
  expect(
    (await searchDamage({ ...search, slots: [[], ...search.slots.slice(1)] }, async () => hit(1)))
      .tested,
  ).toBe(0)
})

const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]
it.skipIf(!local)(
  "matches an independent enumeration of actual Ysin rotation damage with locked mains and owners",
  async () => {
    if (!local) throw new Error("missing local engine")
    const engine = await local()
    const key = "KamisatoAyaka"
    const character = {
      key,
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const weapon = {
      key: "MistsplitterReforged",
      level: 90,
      ascension: 6,
      refinement: 1,
      location: key,
      lock: false,
    }
    const profile = {
      ...defaultProfile(key),
      sets: [],
      mains: { sands: "atk_", goblet: "cryo_dmg_", circlet: "critRate_" },
    }
    const groups = SLOTS.map((slot, i) =>
      ["BlizzardStrayer", "GladiatorsFinale"].map((set, j) =>
        piece(slot, set, 7.77 * (1 + ((i + j) % 3))),
      ),
    )
    const pieces = groups.flat()
    const bag = [
      ...pieces,
      { ...piece("goblet", "BlizzardStrayer"), mainStatKey: "atk_" },
      { ...piece("flower", "BlizzardStrayer"), location: "Other" },
      { ...piece("sands", "BlizzardStrayer"), level: 16 },
      piece("flower", "MissingSet"),
    ]
    const study = damageCandidates(character, weapon, bag, profile, {
      borrow: false,
      maxLevel: true,
    })
    if (!study) throw new Error("missing study")
    expect(study.skipped).toBe(1)
    const result = await searchDamage(study, engine.evaluate)
    let best = 0
    for (let i = 0; i < 32; i++) {
      const row = groups.map((group, j) => group[(i >> j) & 1]).filter(p => !!p)
      const build = damageInput(character, weapon, row, result.rotation)
      if (!build) throw new Error("missing input")
      best = Math.max(best, (await engine.evaluate(build))?.expected ?? 0)
    }
    expect(result.indices.every(index => index < pieces.length)).toBe(true)
    expect(result.total).toBe(32)
    expect(result.tested).toBe(32)
    expect(result.leaders?.[0]?.damage).toBeCloseTo(best, 7)
  },
)

it("counts only legal combinations for a locked four-piece set or two pairs", async () => {
  for (const required of [1, 2]) {
    const search = inventory(3)
    search.required = required
    for (const slot of search.slots) {
      for (const item of slot) item.group = Number(item.set) < required ? Number(item.set) : -1
    }
    const seen = new Set<number>()
    const result = await searchDamage(search, async ({ artifactData }) => {
      const { totalSubStats, activeSetIds } = artifactData
      const code = totalSubStats.code
      if (
        code === undefined ||
        !activeSetIds.includes("200") ||
        !activeSetIds.includes(required === 1 ? "201" : "210")
      )
        throw new Error("invalid combination")
      seen.add(code)
      return hit(1 + code)
    })
    const expected = required === 1 ? 11 : 50
    expect(result.tested).toBe(expected)
    expect(result.total).toBe(expected)
    expect(seen.size).toBe(expected)
    expect(result.leaders?.[0]?.damage).toBe(1 + Math.max(...seen))
  }
})
