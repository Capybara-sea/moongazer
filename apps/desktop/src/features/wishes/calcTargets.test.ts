// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import { itemIdOf } from "@/domain/wishes"
import { type Target, targetCopies } from "./CalcTargets"

const xiangling = itemIdOf("characters", "Xiangling")
if (xiangling === undefined) throw new Error("the bundled data has no such character")

const account: Account = {
  characters: [
    {
      key: "Xiangling",
      level: 80,
      ascension: 5,
      constellation: 1,
      talent: { auto: 1, skill: 1, burst: 1 },
    },
  ],
  weapons: [],
  artifacts: [],
  materials: new Map(),
  characterInfo: new Map(),
}

let nextId = 1
function target(itemId: number, to: number): Target {
  return { id: nextId++, kind: "characters", itemId, to }
}

describe("copies a target still takes", () => {
  it("counts the same item again only past the level already counted", () => {
    expect(targetCopies([target(xiangling, 3), target(xiangling, 5)], account)).toEqual([2, 2])
    expect(targetCopies([target(xiangling, 5), target(xiangling, 3)], account)).toEqual([4, 0])
    expect(targetCopies([target(xiangling, 0), target(xiangling, 2)], undefined)).toEqual([1, 2])
  })

  it("counts every custom target on its own", () => {
    expect(targetCopies([target(0, 2), target(0, 2)], account)).toEqual([3, 3])
  })
})
