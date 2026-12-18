// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Character } from "@/domain/good"
import { visibleCharacters } from "./order"

function character(key: string, level: number): Character {
  return {
    key,
    level,
    ascension: 6,
    constellation: 0,
    talent: { auto: 1, skill: 1, burst: 1 },
  }
}

const roster = [character("FakeHeroA", 90), character("FakeHeroB", 80)]
const all = { element: null, rarity: null, query: "", sort: "level" } as const
const noMarks = () => undefined

describe("visibleCharacters", () => {
  it("keeps every character when no rarity is chosen", () => {
    expect(visibleCharacters(roster, all, noMarks)).toHaveLength(2)
  })

  it("leaves out characters of the other rarity", () => {
    expect(visibleCharacters(roster, { ...all, rarity: 5 }, noMarks)).toEqual([])
  })

  describe("by artifact score", () => {
    const marks: Record<string, number> = { FakeHeroA: 12.5, FakeHeroC: 40, FakeHeroD: 12.5 }
    const markOf = (key: string) => marks[key]
    const keys = (list: readonly Character[]) => list.map(c => c.key)
    const party = [
      character("FakeHeroA", 90),
      character("FakeHeroB", 90),
      character("FakeHeroC", 20),
      character("FakeHeroD", 80),
      character("FakeHeroE", 1),
    ]

    it("puts the highest score first and the characters without one last", () => {
      expect(keys(visibleCharacters(party, { ...all, sort: "mark" }, markOf))).toEqual([
        "FakeHeroC",
        "FakeHeroA",
        "FakeHeroD",
        "FakeHeroB",
        "FakeHeroE",
      ])
    })
  })
})
