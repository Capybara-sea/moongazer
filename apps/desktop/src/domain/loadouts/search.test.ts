// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { type Artifact, SLOTS } from "@/domain/good"
import { type DamageSearch, searchDamage } from "./damageSearch"
import { fitsSet, missingRequirements, optimize, resolvePlan } from "./optimize"
import { defaultProfile } from "./profiles"
import { rankedScore } from "./score"
import { visuallyUnique } from "./screen"

const profile = { ...defaultProfile("Test"), weights: { critDMG_: 100 }, sets: ["A", "B"] }
const slots = SLOTS.map((slotKey, i) =>
  ["A", "B", "C"].map(
    (setKey, j): Artifact => ({
      slotKey,
      setKey,
      guid: `mock-${i}-${j}`,
      rarity: 5,
      level: 20,
      lock: false,
      location: "",
      mainStatKey: i === 0 ? "hp" : i === 1 ? "atk" : "atk_",
      substats: [
        { key: "critDMG_", value: ((((i + 3) * (j + 2)) % 5) + 1) * 7.77 },
        { key: "hp_", value: (j + 1) * 5.83 },
      ],
      unactivatedSubstats: [],
      elixirCrafted: false,
      astralMark: false,
    }),
  ),
)
const bag = slots.flat()
const options = { borrow: false, maxLevel: true }

describe("artifact assignment", () => {
  it("reports missing slots and set coverage under the actual search filters", () => {
    const limited = bag.map(p =>
      p.slotKey === "sands"
        ? { ...p, level: 0 }
        : p.slotKey === "circlet"
          ? { ...p, location: "Other" }
          : p,
    )
    const target = { ...profile, sets: ["A"] }
    const copy = limited.find(p => p.slotKey === "flower" && p.setKey === "A")
    if (!copy) throw new Error("missing flower")
    const [result] = missingRequirements([...limited, { ...copy }], [target], options)
    expect(result?.missing.join(",")).toBe("sands,circlet")
    expect(result?.sets[0]?.available).toBe(3)
    expect(result?.sets[0]?.required).toBe(4)
    const [relaxed] = missingRequirements(limited, [target], { maxLevel: false, borrow: true })
    expect(relaxed?.missing.length).toBe(0)
    expect(relaxed?.sets.length).toBe(0)
  })
  it("detects two two-piece sets competing for the same slots", () => {
    const pool = bag.filter(
      p => p.setKey === "C" || p.slotKey === "flower" || p.slotKey === "plume",
    )
    const [result] = missingRequirements(pool, [profile], options)
    expect(result?.missing.length).toBe(0)
    expect(result?.sets.length).toBe(0)
    expect(result?.overlap).toBe(true)
    expect(optimize(pool, [profile], options)).toBeUndefined()
  })
  it("matches exhaustive two-character search with contested two-piece sets", () => {
    const other = {
      ...profile,
      key: "Second",
      sets: ["B", "C"],
      weights: { hp_: 80, critDMG_: 30 },
    }
    const team = [profile, other]
    const result = optimize(bag, team, options)
    if (!result) throw new Error("missing assignment")
    let best = -1
    const first: Artifact[] = []
    const second: Artifact[] = []
    function visit(i: number, score: number) {
      const slot = slots[i]
      if (!slot) {
        if (fitsSet(first, profile) && fitsSet(second, other)) best = Math.max(best, score)
        return
      }
      for (const a of slot)
        for (const b of slot) {
          if (a === b) continue
          first.push(a)
          second.push(b)
          visit(i + 1, score + rankedScore(a, profile) + rankedScore(b, other))
          first.pop()
          second.pop()
        }
    }
    visit(0, 0)
    const total = result.reduce(
      (sum, row, i) => sum + row.reduce((n, p) => n + rankedScore(p, team[i] ?? profile), 0),
      0,
    )
    expect(total).toBeCloseTo(best, 7)
    expect(new Set(result.flat()).size).toBe(10)
  })

  it("keeps the selected items across owner changes but not after enhancement or consumption", () => {
    const selected = optimize(bag, [profile], options)?.[0] ?? []
    const swapped = selected.map(p => ({ ...p, location: "Other" }))
    expect(resolvePlan(swapped, selected)?.length).toBe(5)
    expect(resolvePlan(swapped.slice(1), selected)).toBeUndefined()
    expect(
      resolvePlan(
        swapped.map(p => ({ ...p, level: 19 })),
        selected,
      ),
    ).toBeUndefined()
    expect(
      resolvePlan(
        swapped.map(p => ({ ...p, substats: [] })),
        selected,
      ),
    ).toBeUndefined()
    const anonymous = selected.map(p => ({ ...p, guid: undefined }))
    expect(resolvePlan(anonymous, anonymous)?.length).toBe(5)
    expect(
      resolvePlan(
        anonymous.map(p => ({ ...p })),
        anonymous,
      ),
    ).toBeUndefined()
  })

  it("refuses a duplicate even when its owner, lock and substat order differ", () => {
    const piece = bag[0]
    if (!piece) throw new Error("missing piece")
    expect(visuallyUnique(piece, bag)).toBe(true)
    const copy = {
      ...piece,
      guid: "mock-other",
      location: "Second",
      lock: true,
      substats: [...piece.substats].reverse(),
    }
    expect(visuallyUnique(piece, [...bag, copy])).toBe(false)
  })
})

describe("rotation damage search", () => {
  const search: DamageSearch = {
    kind: "search",
    required: 1,
    base: {
      avatarId: "Test",
      rotation: undefined,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
      weapon: { itemId: "Sample", level: 90, ascension: 6, refinement: 1 },
    },
    slots: SLOTS.map((slot, i) =>
      [0, 1, 2].map(j => ({
        slot,
        index: 3 * i + j,
        preferred: j === 0,
        worn: j === 1,
        group: j === 2 ? -1 : 0,
        set: j === 2 ? "20000" : "10000",
        main: { type: "main", value: 1 },
        subs: { power: j === 2 ? 10 + i : j === 1 ? 3 : 2 },
      })),
    ),
  }
  it("moves an off-set slot and improves several other slots together", async () => {
    const answer = await searchDamage(search, async ({ artifactData: stats }) => {
      expect(stats.activeSetIds.includes("2100001")).toBe(true)
      return {
        expected: stats.totalSubStats.power ?? 0,
        rotation: "Test",
        attack: 0,
        recharge: 100,
      }
    })
    expect(answer.indices.join(",")).toBe("1,4,7,10,14")
    expect(answer.tested).toBeGreaterThan(6)
  })
  it("tests all legal off-set pieces and keeps the first working rotation", async () => {
    const extended = search.slots.map(slot => {
      const off = slot.find(item => item.group < 0)
      if (off?.slot !== "flower") return slot
      return [...slot, { ...off, index: 15, subs: { power: 100 } }]
    })
    let calls = 0
    const result = await searchDamage({ ...search, slots: extended }, async input => {
      expect(input.rotation).toBe(calls++ === 0 ? undefined : "First")
      const power = input.artifactData.totalSubStats.power ?? 0
      return { expected: power, rotation: "First", attack: 0, recharge: 100 }
    })
    expect(result.rotation).toBe("First")
    expect(result.indices[0]).toBe(15)
    expect(result.tested).toBe(calls)
  })

  it("checks both pairs, including a swap of their slot positions", async () => {
    const pairs = search.slots.map((slot, i) =>
      slot.map((piece, j) => ({
        ...piece,
        group: j === 1 ? 1 : piece.group,
        set: j === 1 ? "30000" : piece.set,
        subs: { power: j === i % 2 ? 10 : 1 },
      })),
    )
    const result = await searchDamage({ ...search, slots: pairs, required: 2 }, async input => {
      const { activeSetIds, totalSubStats } = input.artifactData
      expect(activeSetIds).toContain("2100000")
      expect(activeSetIds).toContain("2300000")
      return {
        expected: totalSubStats.power ?? 0,
        rotation: "Test",
        attack: 0,
        recharge: 100,
      }
    })
    expect(result.indices.join(",")).toBe("0,4,6,10,12")
  })

  it("does not try a different rotation or an infeasible set", async () => {
    const fixed = { ...search, base: { ...search.base, rotation: "Selected" } }
    const invalid = await searchDamage(fixed, async input => {
      expect(input.rotation).toBe("Selected")
      return { expected: 100, rotation: "Other", attack: 0, recharge: 100 }
    })
    expect(invalid.indices).toHaveLength(0)
    const missing = await searchDamage({ ...search, required: 2 }, async () => {
      throw new Error("No second set in inventory")
    })
    expect(missing.tested).toBe(0)
    expect(missing.indices).toHaveLength(0)
  })

  it("never recommends a build when the rotation has no damage", async () => {
    expect((await searchDamage(search, async () => null)).indices).toHaveLength(0)
  })
})
