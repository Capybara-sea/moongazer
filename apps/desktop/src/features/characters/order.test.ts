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

describe("visibleCharacters", () => {
  it("keeps every character when no rarity is chosen", () => {
    expect(visibleCharacters(roster, all)).toHaveLength(2)
  })

  it("leaves out characters of the other rarity", () => {
    expect(visibleCharacters(roster, { ...all, rarity: 5 })).toEqual([])
  })
})
