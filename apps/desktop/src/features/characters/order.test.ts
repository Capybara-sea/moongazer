// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Character } from "@/domain/good"
import { type ListInfos, setOptions, shownSet, visibleCharacters } from "./order"

function character(key: string, level: number): Character {
  return {
    key,
    level,
    ascension: 6,
    constellation: 0,
    talent: { auto: 1, skill: 1, burst: 1 },
  }
}

function set(key: string, count: number) {
  return { key, name: key, rarity: 5, count }
}

const roster = [character("FakeHeroA", 90), character("FakeHeroB", 80)]
const all = { element: null, rarity: null, set: null, query: "", sort: "level" } as const
const none: ListInfos = new Map()
const keys = (list: readonly Character[]) => list.map(c => c.key)

describe("visibleCharacters", () => {
  it("keeps every character when no rarity is chosen", () => {
    expect(visibleCharacters(roster, all, none)).toHaveLength(2)
  })

  it("puts both manual tiers ahead of every sort and keeps the selected order within them", () => {
    const heroes = [
      character("Kaeya", 90),
      character("Lisa", 70),
      { ...character("Jean", 60), constellation: 2 },
      character("Amber", 1),
    ]
    const favorites = { Amber: "favorite", Lisa: "liked", Jean: "liked" } as const
    const keys = (sort: "rarity" | "constellation" | "level") =>
      visibleCharacters(heroes, { ...all, sort, favorites }, none).map(c => c.key)
    expect(keys("level")).toEqual(["Amber", "Lisa", "Jean", "Kaeya"])
    expect(keys("rarity")).toEqual(["Amber", "Jean", "Lisa", "Kaeya"])
    expect(keys("constellation")).toEqual(["Amber", "Jean", "Lisa", "Kaeya"])
    expect(
      visibleCharacters(heroes, { ...all, favorites, rarity: 5 }, none).map(c => c.key),
    ).toEqual(["Jean"])
    expect(visibleCharacters(heroes, all, none)[0]?.key).toBe("Kaeya")
  })

  it("leaves out characters of the other rarity", () => {
    expect(visibleCharacters(roster, { ...all, rarity: 5 }, none)).toEqual([])
  })

  it("keeps the characters whose card shows the chosen set", () => {
    const infos: ListInfos = new Map([
      ["FakeHeroA", { sets: [set("FakeSetX", 2), set("FakeSetY", 2)] }],
      ["FakeHeroB", { sets: [set("FakeSetY", 4)] }],
    ])
    expect(keys(visibleCharacters(roster, { ...all, set: "FakeSetX" }, infos))).toEqual([
      "FakeHeroA",
    ])
    expect(visibleCharacters(roster, { ...all, set: "FakeSetY" }, infos)).toHaveLength(2)
    expect(visibleCharacters(roster, { ...all, set: "FakeSetZ" }, infos)).toEqual([])
  })

  it("sorts by artifact score, highest first, the characters without one last", () => {
    const mark = (total: number) => ({ mark: { total, grade: "B" } })
    const infos: ListInfos = new Map([
      ["FakeHeroA", mark(12.5)],
      ["FakeHeroC", mark(40)],
      ["FakeHeroD", mark(12.5)],
    ])
    const party = [
      character("FakeHeroA", 90),
      character("FakeHeroB", 90),
      character("FakeHeroC", 20),
      character("FakeHeroD", 80),
      character("FakeHeroE", 1),
    ]
    expect(keys(visibleCharacters(party, { ...all, sort: "mark" }, infos))).toEqual([
      "FakeHeroC",
      "FakeHeroA",
      "FakeHeroD",
      "FakeHeroB",
      "FakeHeroE",
    ])
  })
})

describe("shownSet", () => {
  const infos: ListInfos = new Map([
    ["FakeHeroA", { sets: [set("FakeSetX", 2)] }],
    ["FakeHeroB", {}],
  ])

  it("keeps a set some card shows", () => {
    expect(shownSet(infos, "FakeSetX")).toBe("FakeSetX")
  })

  it("drops a set no card shows, as one picked in another snapshot", () => {
    expect(shownSet(infos, "FakeSetZ")).toBeNull()
  })
})

describe("setOptions", () => {
  it("lists each set on the cards once, by name, with how many characters show it", () => {
    const infos: ListInfos = new Map([
      ["FakeHeroA", { sets: [set("FakeSetY", 2), set("FakeSetX", 2)] }],
      ["FakeHeroB", { sets: [set("FakeSetY", 4)] }],
      ["FakeHeroC", {}],
    ])
    expect(setOptions(infos)).toEqual([
      { value: "FakeSetX", label: "FakeSetX", count: 1 },
      { value: "FakeSetY", label: "FakeSetY", count: 2 },
    ])
  })
})
