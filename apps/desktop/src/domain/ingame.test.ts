// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Artifact } from "./good"
import { bagOrder, lockTargets } from "./ingame"

function piece(guid: string | undefined, rarity = 5, lock = false): Artifact {
  return {
    setKey: "GladiatorsFinale",
    slotKey: "flower",
    level: 20,
    rarity,
    mainStatKey: "hp",
    location: "",
    lock,
    substats: [],
    unactivatedSubstats: [],
    astralMark: false,
    elixirCrafted: false,
    guid,
  }
}

describe("bagOrder", () => {
  it("lists 5-star pieces from the highest guid down, past a number's precision", () => {
    const artifacts = [
      piece("30064771072001"),
      piece("30064771072100"),
      piece("9007199254740993"),
      piece("9007199254740992"),
      piece("30064771072050", 4),
      piece(undefined),
    ]
    expect(bagOrder(artifacts)).toEqual([
      "9007199254740993",
      "9007199254740992",
      "30064771072100",
      "30064771072001",
    ])
  })
})

describe("lockTargets", () => {
  it("leaves out pieces locked as asked already and pieces the bag cannot place", () => {
    const artifacts = [piece("11", 5, true), piece("12"), piece("13", 4), piece("14")]
    const picked = new Set(["11", "12", "13"])
    expect(lockTargets(artifacts, picked, true)).toEqual([{ guid: "12", lock: true }])
    expect(lockTargets(artifacts, picked, false)).toEqual([{ guid: "11", lock: false }])
  })
})
