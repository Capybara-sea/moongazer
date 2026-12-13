// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import { cookingView, listedRecipes, RECIPES, SPECIAL_DISHES, serverOf } from "./cooking"
import { lookup } from "./names"

const special = RECIPES.find(r => r.special)
const plain = RECIPES.find(r => !r.special)
if (!special?.special || !plain) throw new Error("the bundled table has no recipes")
const SHOW_ALL = { ended: true, otherServer: true }
const limited = RECIPES.find(r => r.until && !r.region)
const overseas = RECIPES.find(r => r.region === "global")
if (!limited?.until || !overseas) throw new Error("the bundled table has no limited recipes")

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
      SHOW_ALL,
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
      SHOW_ALL,
    )
    const row = view?.rows.find(r => r.info.id === special.id)
    expect([row?.specialHad, row?.specialOwned, view?.specialsHad]).toEqual([true, true, 1])
  })

  it("leaves special dishes unknown without the archive, and the page empty without recipes", () => {
    const view = cookingView(
      parseAccount({ format: "GOOD", gi_collections: { recipes: {} } }),
      SHOW_ALL,
    )
    expect(view?.specialsHad).toBeUndefined()
    expect(view?.rows.find(r => r.info.id === special.id)?.specialHad).toBeUndefined()
    expect(
      cookingView(parseAccount({ format: "GOOD", gi_collections: {} }), SHOW_ALL),
    ).toBeUndefined()
  })
})

describe("recipes the account can no longer learn", () => {
  const account = (uid: number, recipes: Record<number, number> = {}) =>
    parseAccount({ format: "GOOD", gi_player: { uid }, gi_collections: { recipes } })
  const ids = (view: ReturnType<typeof cookingView>) => view?.rows.map(r => r.info.id) ?? []

  it("leaves out one past its last day while unlearned, and counts it once learned", () => {
    const shown = { ended: false, otherServer: true }
    const before = cookingView(account(100000001), shown, limited.until)
    expect(ids(before)).toContain(limited.id)
    const after = cookingView(account(100000001), shown, "9999-01-01")
    expect(ids(after)).not.toContain(limited.id)
    expect(after?.hidden).toBeGreaterThan(0)
    const learned = cookingView(account(100000001, { [limited.id]: 1 }), shown, "9999-01-01")
    expect(ids(learned)).toContain(limited.id)
    expect(learned?.learned).toBe(1)
  })

  it("leaves out one of the other servers, and keeps it without a UID", () => {
    const shown = { ended: true, otherServer: false }
    expect(ids(cookingView(account(100000001), shown))).not.toContain(overseas.id)
    expect(ids(cookingView(account(800000001), shown))).toContain(overseas.id)
    const noUid = parseAccount({ format: "GOOD", gi_collections: { recipes: {} } })
    expect(ids(cookingView(noUid, shown))).toContain(overseas.id)
  })

  it("tells the servers apart by the UID", () => {
    expect([1, 2, 3, 5, 6, 7, 8, 9].map(d => serverOf(d * 100000000 + 7))).toEqual([
      "cn",
      "cn",
      "cn",
      "cn",
      "global",
      "global",
      "global",
      "global",
    ])
    expect([serverOf(1800000007), serverOf(undefined), serverOf(0)]).toEqual([
      "global",
      undefined,
      undefined,
    ])
  })
})

describe("listedRecipes", () => {
  it("lists recipes by type and status", () => {
    const view = cookingView(
      parseAccount({ format: "GOOD", gi_collections: { recipes: { [special.id]: special.most } } }),
      SHOW_ALL,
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
    const view = cookingView(
      parseAccount({ format: "GOOD", gi_collections: { recipes: {} } }),
      SHOW_ALL,
    )
    if (!view || !special.special) throw new Error("no view")
    const ids = (query: string) => listedRecipes(view, null, "all", query).map(r => r.info.id)
    expect(ids(special.name.toUpperCase())).toContain(special.id)
    expect(ids(` ${lookup("materials", special.special.dish).name} `)).toContain(special.id)
    expect(ids("no dish is called this")).toEqual([])
  })

  it("keeps the stars and the special dish's status the columns pick", () => {
    const dish = special.special
    if (!dish) throw new Error("no special dish")
    const view = cookingView(
      parseAccount({
        format: "GOOD",
        gi_collections: { recipes: {}, archive: { materials: [dish.codex] } },
      }),
      SHOW_ALL,
    )
    if (!view) throw new Error("no view")
    const listed = (rarity: number, of: "all" | "any" | "had" | "notOwned") =>
      listedRecipes(view, null, "all", "", { rarity, special: of }).map(r => r.info.id)
    expect(listed(special.rarity, "all")).toHaveLength(
      RECIPES.filter(r => r.rarity === special.rarity).length,
    )
    expect(listed(0, "any")).toHaveLength(SPECIAL_DISHES)
    expect(listed(0, "had")).toEqual([special.id])
    expect(listed(0, "notOwned")).not.toContain(special.id)
  })
})
