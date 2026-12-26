// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { QUESTS } from "./quests"
import { characterStats } from "./stats"
import { GAIN_QUESTS, travelerGains } from "./travelerGains"

const finished = (...quests: number[]) =>
  travelerGains({ collections: { quests: new Set(quests) } })

describe("travelerGains", () => {
  it("goes by quests that are in the game's data", () => {
    const known = new Set(QUESTS.flatMap(quest => quest.quests))
    expect(GAIN_QUESTS.filter(quest => !known.has(quest))).toEqual([])
  })

  it("gives nothing before the quests, or when they were not read", () => {
    const none = { base: { hp: 0, atk: 0 }, stats: { eleMas: 0 } }
    expect(finished()).toEqual(none)
    expect(travelerGains({ collections: undefined })).toEqual(none)
  })

  it("raises the base stats, which percentages go by", () => {
    const traveler = {
      key: "TravelerAnemo",
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 1, skill: 1, burst: 1 },
    }
    const before = characterStats(traveler, undefined, [])
    const stats = characterStats(traveler, undefined, [], finished(3006, 15035))
    if (!before || !stats) throw new Error("no stats for the Traveler")
    expect(stats.atk.base - before.atk.base).toBeCloseTo(10)
    // The ascension stat is 24% ATK.
    expect(stats.atk.total - before.atk.total).toBeCloseTo(12.4)
    expect(stats.hp.base - before.hp.base).toBeCloseTo(50)
    expect(stats.eleMas).toBe(15)
  })
})
