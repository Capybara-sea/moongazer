// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import { cookingView, listedRecipes, RECIPES, SPECIAL_DISHES } from "./cooking"
import { lookup } from "./names"

const special = RECIPES.find(r => r.special)
const plain = RECIPES.find(r => !r.special)
if (!special?.special || !plain) throw new Error("the bundled table has no recipes")

describe("cookingView", () => {
  it("has the game's recipes and special dishes, each recipe with a source or known at start", () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(288)
    expect(SPECIAL_DISHES).toBeGreaterThanOrEqual(121)
    expect(RECIPES.filter(r => !r.starter && r.sources.length === 0)).toEqual([])
  })

  it("tells not learned, short of the most proficiency and complete apart", () => {
    const view = cookingView(
      parseAccount({
        format: "GOOD",
        gi_collections: { recipes: { [special.id]: special.most, [plain.id]: 0 } },
      }),
    )
    const status = (id: number) => view?.rows.find(r => r.info.id === id)?.status
    expect(status(special.id)).toBe("mastered")
    expect(status(plain.id)).toBe("learning")
    expect(view?.rows.filter(r => r.status === "unlearned").length).toBe(RECIPES.length - 2)
    expect([view?.learned, view?.mastered]).toEqual([2, 1])
  })

  it("reads special dishes from the archive, by codex id", () => {
    const dish = special.special
    if (!dish) throw new Error("no special dish")
    const view = cookingView(
      parseAccount({
        format: "GOOD",
        characters: [{ key: dish.character, level: 1, constellation: 0, ascension: 0 }],
        gi_collections: { recipes: {}, archive: { materials: [dish.codex] } },
      }),
    )
    const row = view?.rows.find(r => r.info.id === special.id)
    expect([row?.specialHad, row?.specialOwned, view?.specialsHad]).toEqual([true, true, 1])
  })

  it("leaves special dishes unknown without the archive, and the page empty without recipes", () => {
    const view = cookingView(parseAccount({ format: "GOOD", gi_collections: { recipes: {} } }))
    expect(view?.specialsHad).toBeUndefined()
    expect(view?.rows.find(r => r.info.id === special.id)?.specialHad).toBeUndefined()
    expect(cookingView(parseAccount({ format: "GOOD", gi_collections: {} }))).toBeUndefined()
  })
})

describe("listedRecipes", () => {
  it("counts recipes alone, not the special dishes shown under them", () => {
    const view = cookingView(
      parseAccount({ format: "GOOD", gi_collections: { recipes: { [special.id]: special.most } } }),
    )
    if (!view) throw new Error("no view")
    expect(listedRecipes(view, null, "all")).toHaveLength(RECIPES.length)
    expect(listedRecipes(view, null, "mastered").map(r => r.info.id)).toEqual([special.id])
    const type = special.type
    expect(listedRecipes(view, type, "all")).toHaveLength(
      RECIPES.filter(r => r.type === type).length,
    )
  })

  it("finds a dish by its name or its special dish's, in any case", () => {
    const view = cookingView(parseAccount({ format: "GOOD", gi_collections: { recipes: {} } }))
    if (!view || !special.special) throw new Error("no view")
    const ids = (query: string) => listedRecipes(view, null, "all", query).map(r => r.info.id)
    expect(ids(special.name.toUpperCase())).toContain(special.id)
    expect(ids(` ${lookup("materials", special.special.dish).name} `)).toContain(special.id)
    expect(ids("no dish is called this")).toEqual([])
    const dish = lookup("materials", special.special.dish).name
    expect(listedRecipes(view, null, "all", dish, false).map(r => r.info.id)).not.toContain(
      special.id,
    )
  })
})
