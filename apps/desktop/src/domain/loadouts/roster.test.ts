// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { names } from "@/domain/gameData"
import type { Character } from "@/domain/good"
import { lookup } from "@/domain/names"
import { readSettings } from "./profiles"
import {
  ALL_CHARACTERS,
  type Favorites,
  groupedCharacters,
  rosterFor,
  tierFor,
  visibleRoster,
} from "./roster"

const trained: Character = {
  key: "Kaeya",
  level: 80,
  ascension: 6,
  constellation: 0,
  talent: { auto: 1, skill: 9, burst: 1 },
}

describe("loadout preferences", () => {
  it("requires level, ascension and any one base talent together", () => {
    for (const slot of ["auto", "skill", "burst"]) {
      const talent = { auto: 1, skill: 1, burst: 1, [slot]: 9 }
      expect(tierFor({ ...trained, talent })).toBe("neutral")
    }
    expect(tierFor({ ...trained, level: 79 })).toBe("collection")
    expect(tierFor({ ...trained, ascension: 5 })).toBe("collection")
    expect(
      tierFor({ ...trained, level: 90, constellation: 6, talent: { auto: 8, skill: 8, burst: 8 } }),
    ).toBe("collection")
    expect(tierFor({ ...trained, level: 90, talent: { auto: 10, skill: 10, burst: 10 } })).toBe(
      "neutral",
    )
  })

  it("uses an explicit mark at any investment and keeps unowned characters out of automatic tiers", () => {
    const unowned = { key: trained.key }
    expect(tierFor(unowned)).toBeUndefined()
    expect(tierFor(unowned, { Kaeya: "liked" })).toBe("liked")
    expect(tierFor({ ...trained, level: 1 }, { Kaeya: "favorite" })).toBe("favorite")
    expect(tierFor(trained, { Kaeya: "favorite" })).toBe("favorite")
    expect(tierFor({ ...trained, level: 1 }, {})).toBe("collection")
    expect(tierFor(trained, {})).toBe("neutral")
  })

  it("only restores manual choices from the known roster", () => {
    const { favorites } = readSettings({
      favorites: {
        Kaeya: "liked",
        Lisa: "favorite",
        Amber: "neutral",
        Jean: "collection",
        Invalid: "liked",
      },
    })
    expect(Object.keys(favorites ?? {})).toHaveLength(2)
    expect(favorites?.Kaeya).toBe("liked")
    expect(favorites?.Lisa).toBe("favorite")
    expect(tierFor(trained, readSettings({ team: [] }).favorites)).toBe("neutral")
  })

  it("merges the full catalog with the snapshot and filters by ownership, tier and localized name", () => {
    const roster = rosterFor([trained, { ...trained, level: 90, key: "NewCharacter" }])
    expect(roster.length).toBe(Object.keys(names.characters).length + 1)
    expect(roster[0]?.member.level).toBe(90)
    expect(roster[1]?.member.level).toBe(80)
    const favorites: Favorites = { Kaeya: "liked", Lisa: "liked" }
    const liked = { ...ALL_CHARACTERS, tier: "liked" } as const
    expect(visibleRoster(roster, favorites, ALL_CHARACTERS)).toHaveLength(roster.length)
    expect(visibleRoster(roster, favorites, liked)).toHaveLength(2)
    expect(visibleRoster(roster, favorites, { ...liked, ownedOnly: true })).toHaveLength(1)
    const query = ` ${lookup("characters", "Lisa").name.toUpperCase()} `
    expect(visibleRoster(roster, favorites, { ...liked, query })).toHaveLength(1)
    expect(visibleRoster(roster, favorites, { ...liked, query, ownedOnly: true })).toHaveLength(0)
    expect(
      visibleRoster(roster, favorites, { ...ALL_CHARACTERS, tier: "collection" }),
    ).toHaveLength(0)
  })

  it("raises marked cards immediately and returns them to level order when cleared", () => {
    const roster = rosterFor([trained, { ...trained, key: "Amber", level: 1 }])
    const cards = visibleRoster(roster, { Lisa: "favorite", Amber: "liked" }, ALL_CHARACTERS)
    expect(cards[0]?.member.key).toBe("Lisa")
    expect(cards[1]?.member.key).toBe("Amber")
    expect(cards[2]?.member.key).toBe("Kaeya")
    expect(visibleRoster(roster, {}, ALL_CHARACTERS)[0]?.member.key).toBe("Kaeya")
  })

  it("groups picker entries by preference before level without mutating the input", () => {
    const members = [
      trained,
      { ...trained, key: "Amber", level: 25 },
      { ...trained, key: "Lisa", level: 1 },
      { ...trained, key: "Jean", level: 90 },
      { key: "Fischl" },
      { ...trained, key: "Barbara", level: 20 },
    ]
    const groups = groupedCharacters(members, { Lisa: "favorite", Amber: "liked" })
    expect(groups.map(item => item.tier)).toEqual([
      "favorite",
      "liked",
      "neutral",
      "neutral",
      "collection",
      undefined,
    ])
    expect(groups[2]?.member.level).toBe(90)
    expect(members[0]?.key).toBe(trained.key)
  })
})
