// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import assert from "node:assert/strict"
import { test } from "node:test"
import { customTemplate } from "./customCosts.ts"

test("the weekly slot offers a boss's drops no character needs yet, by id", () => {
  const ids = ["Other", "First", "Second", "Third"]
  const { families } = customTemplate(
    {
      costs: [
        [{ Flower: 1 }, { Flower: 1, Heart: 1, Gem4: 1, Mask1: 1 }],
        [{ Mask1: 1, Book1: 1, Second: 1 }],
      ],
      characters: { Someone: { ascension: 0, talents: [1, 1, 1], order: [] } },
      combine: {
        Gem2: "Gem1",
        Gem3: "Gem2",
        Gem4: "Gem3",
        Mask2: "Mask1",
        Mask3: "Mask2",
        Book2: "Book1",
        Book3: "Book2",
      },
      convert: {
        gem: [],
        weekly: [
          { cost: "Solvent", count: 1, members: ["First", "Second", "Third"] },
          { cost: "Solvent", count: 1, members: ["Other"] },
        ],
      },
    },
    ["Someone"],
    new Map(ids.map((key, id) => [key, id + 1])),
  )
  assert.deepEqual(families.weekly, [["Other"], ["First"], ["Second"], ["Third"]])
  assert.deepEqual(families.boss, [["Heart"]])
})
