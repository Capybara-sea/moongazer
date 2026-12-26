// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import { matchingRecipes, recipePlan, SPECIAL_RECIPES } from "./recipePlan"

function recipe(key: string) {
  const row = SPECIAL_RECIPES.find(r => r.special.character === key)
  if (!row) throw new Error("missing special recipe")
  return row
}

const pie = recipe("Eula")
const steak = recipe("Amber")
const cake = recipe("Escoffier")

describe("special dish inventory targets", () => {
  it("matches character, dish and base recipe in the current language", () => {
    for (const query of [pie.character.name, pie.dish.name, pie.info.name]) {
      expect(matchingRecipes(` ${query} `)).toContain(pie)
    }
    expect(matchingRecipes("", new Set(["Amber"]))).toEqual([steak])
  })

  it("subtracts dishes before rounding each estimate and shares ingredient stock", () => {
    const account = parseAccount({
      format: "GOOD",
      materials: { StormcrestPie: 519, RawMeat: 45, Flour: 21 },
      gi_collections: { recipes: {} },
    })
    const plan = recipePlan(
      new Map([
        [pie.info.id, null],
        [steak.info.id, 1],
      ]),
      "520",
      account,
    )
    expect(plan.remaining).toBe(2)
    expect(plan.cooks).toBe(15)
    expect(plan.total).toBe(140)
    expect(plan.short).toBe(75)
    expect(plan.ingredients.find(i => i.key === "RawMeat")?.missing).toBe(5)
    expect(plan.ingredients.find(i => i.key === "Flour")?.missing).toBe(0)
    expect(plan.dishes.filter(d => d.unlearned).length).toBe(1)
  })

  it("uses 15% even for other four-star dishes and rounds up", () => {
    const plan = recipePlan(new Map([[cake.info.id, null]]), "2000")
    expect(plan.cooks).toBe(13334)
    expect(plan.short).toBeUndefined()
    expect(plan.ingredients.every(i => i.have === undefined && i.missing === undefined)).toBe(true)
  })

  it("uses each character's month and day unless a target was edited", () => {
    const plan = recipePlan(
      new Map([
        [pie.info.id, null],
        [steak.info.id, 3],
      ]),
      "birthday",
    )
    expect(plan.remaining).toBe(pie.special.birthday + 3)
    expect(plan.cooks).toBe(pie.special.birthday * 10 + 15)
    expect(
      SPECIAL_RECIPES.every(
        ({ special }) =>
          special.birthday >= 101 &&
          special.birthday <= 1231 &&
          special.birthday % 100 >= 1 &&
          special.birthday % 100 <= 31,
      ),
    ).toBe(true)
  })

  it("needs nothing once stock reaches the target, regardless of archive status", () => {
    const account = parseAccount({
      format: "GOOD",
      materials: { StormcrestPie: 521 },
      gi_collections: { recipes: { [pie.info.id]: 0 }, archive: { materials: [] } },
    })
    const plan = recipePlan(new Map([[pie.info.id, null]]), "520", account)
    expect(plan.dishes[0]?.unlearned).toBe(false)
    expect(plan.cooks).toBe(0)
    expect(plan.short).toBe(0)
    expect(plan.ingredients.length).toBe(0)
  })
})
