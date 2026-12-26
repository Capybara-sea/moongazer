// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { parseAccount } from "@/domain/account"
import { recipePlan, SPECIAL_RECIPES } from "@/domain/recipePlan"
import { text } from "@/i18n"

// Server rendering reads Zustand's initial snapshot without running the load effect.
vi.mock(import("@/stores/recipePlanStore"), async original => {
  const store = await original()
  const { create } = await import("zustand")
  const initial = store.useRecipePlanStore.getInitialState()
  return {
    ...store,
    useRecipePlanStore: create<typeof initial>(() => ({ ...initial, status: "ready" })),
  }
})

vi.stubGlobal("location", { hash: "#/recipes" })
vi.stubGlobal("addEventListener", () => {})
const { DishTable, IngredientTable } = await import("./RecipeTables")
const { RecipesPage } = await import("./RecipesPage")

it("can start a plan before a snapshot is read", () => {
  const page = renderToStaticMarkup(<RecipesPage />)
  expect(page.includes(text.recipePlan.noBag)).toBe(true)
  expect(page.match(/type="checkbox"/g)?.length).toBe(SPECIAL_RECIPES.length)
})

it("shows unlearned recipes and ingredient shortages for a planned dish", () => {
  const pie = SPECIAL_RECIPES.find(r => r.special.dish === "StormcrestPie")
  if (!pie) throw new Error("missing recipe")
  const account = parseAccount({
    format: "GOOD",
    materials: { StormcrestPie: 519, RawMeat: 15 },
    gi_collections: { recipes: {} },
  })
  const plan = recipePlan(new Map([[pie.info.id, null]]), "520", account)
  const dishes = renderToStaticMarkup(<DishTable plan={plan} owned={new Set()} />)
  expect(dishes.includes(text.cookingPage.status.unlearned)).toBe(true)
  expect(dishes.includes(text.cookingPage.specialFilters.notOwned)).toBe(true)
  expect(dishes.includes(pie.info.name)).toBe(true)
  expect(dishes.includes('value="520"')).toBe(true)
  const ingredients = renderToStaticMarkup(<IngredientTable plan={plan} />)
  expect(ingredients.includes(">25</td>")).toBe(true)
  expect(ingredients.includes(text.recipePlan.shortOnly)).toBe(true)
})
