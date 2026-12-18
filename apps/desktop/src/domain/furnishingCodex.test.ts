// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import { FURNISHING_SETS } from "./furnishing"
import {
  BLUEPRINT_TOTAL,
  CODEX,
  CODEX_CATEGORIES,
  type CodexEntry,
  type CodexFilters,
  codexView,
  listedCodex,
} from "./furnishingCodex"

const first = (pick: (entry: CodexEntry) => boolean) => {
  const entry = CODEX.find(pick)
  if (!entry) throw new Error("the bundled table has no such furnishing")
  return entry
}
const made = first(e => e.origin === "craft")
const sold = first(e => e.origin === "tubby")
const other = first(e => e.origin === "other")

const view = (fields: Record<string, unknown>) =>
  codexView(parseAccount({ format: "GOOD", ...fields }))
const read = (fields: Record<string, unknown>) => {
  const found = view(fields)
  if (!found) throw new Error("nothing was read")
  return found
}
const rowOf = (of: ReturnType<typeof read>, { id }: CodexEntry) => of.rows.find(r => r.id === id)

const ALL: CodexFilters = {
  category: null,
  place: [],
  rarity: [],
  origin: [],
  blueprint: [],
  query: "",
}

describe("the furnishing archive's table", () => {
  it("has every furnishing once, each with a type, a source and a place", () => {
    expect(CODEX.length).toBeGreaterThanOrEqual(2200)
    expect(new Set(CODEX.map(e => e.id)).size).toBe(CODEX.length)
    expect(CODEX.every(e => e.types.length > 0 && e.category && (e.indoor || e.outdoor))).toBe(true)
    expect(CODEX.every(e => (e.info.source?.length ?? 0) > 0)).toBe(true)
  })

  it("has every furnishing the gift sets need", () => {
    const ids = new Set(CODEX.map(e => e.id))
    const units = FURNISHING_SETS.flatMap(set => set.units)
    expect(units.every(([id = 0]) => ids.has(id))).toBe(true)
  })

  it("counts the blueprints by category, leaving out recipes nothing teaches", () => {
    expect(BLUEPRINT_TOTAL).toBeGreaterThanOrEqual(1350)
    expect(CODEX_CATEGORIES.reduce((sum, c) => sum + c.blueprints, 0)).toBe(BLUEPRINT_TOTAL)
    const untaught = CODEX.filter(e => e.info.untaught)
    expect(untaught.length).toBeGreaterThan(0)
    expect(untaught.every(e => e.info.recipe && e.origin !== "craft")).toBe(true)
  })
})

describe("codexView", () => {
  it("tells the blueprints learned, and never that one without a blueprint is missing", () => {
    const found = read({
      gi_collections: { blueprints: [made.id, sold.id, 1] },
      mg_furnishings: { [other.id]: 3, 1: 9 },
    })
    expect(found.learned).toBe(1)
    expect(found.learnedIn.get(made.category)).toBe(1)
    expect(found.held).toBe(1)
    expect(rowOf(found, made)).toMatchObject({ blueprint: "learned", have: 0 })
    expect(rowOf(found, sold)).toMatchObject({ blueprint: "none", have: 0 })
    expect(rowOf(found, other)).toMatchObject({ blueprint: "none", have: 3 })
  })

  it("keeps what was not read apart from none", () => {
    const noBag = read({ gi_collections: { blueprints: [] } })
    expect(noBag).toMatchObject({ learned: 0, held: undefined })
    expect(rowOf(noBag, made)).toMatchObject({ blueprint: "notLearned", have: undefined })
    const noBlueprints = read({ mg_furnishings: { [made.id]: 2 } })
    expect(noBlueprints).toMatchObject({ learned: undefined, held: 1 })
    expect(rowOf(noBlueprints, made)).toMatchObject({ blueprint: "notRead", have: 2 })
    expect(view({})).toBeUndefined()
  })
})

describe("listedCodex", () => {
  const found = read({ gi_collections: { blueprints: [made.id] } })
  const listed = (filters: Partial<CodexFilters>) => listedCodex(found, { ...ALL, ...filters })

  it("keeps the rows every filter fits", () => {
    expect(listed({})).toHaveLength(CODEX.length)
    expect(listed({ blueprint: ["learned"] }).map(r => r.id)).toEqual([made.id])
    expect(listed({ blueprint: ["notLearned"] })).toHaveLength(BLUEPRINT_TOTAL - 1)
    expect(listed({ blueprint: ["learned"], origin: ["other"] })).toEqual([])
    const tubby = listed({ origin: ["tubby"], blueprint: ["notLearned"] })
    expect(tubby.length).toBeGreaterThan(0)
    expect(tubby.every(r => r.info.blueprintPrice !== undefined)).toBe(true)
    expect(listed({ origin: ["tubby"] }).map(r => r.id)).toContain(sold.id)
    expect(listed({ origin: ["tubby"] }).some(r => r.origin === "other")).toBe(false)
    expect(listed({ category: made.category }).every(r => r.category === made.category)).toBe(true)
    expect(listed({ rarity: [4] }).every(r => r.info.rarity === 4)).toBe(true)
    expect(listed({ query: ` ${made.info.name} ` }).map(r => r.id)).toContain(made.id)
  })

  it("keeps what fits any pick of a column, and some pick of every column", () => {
    expect(listed({ blueprint: ["learned", "notLearned"] })).toHaveLength(BLUEPRINT_TOTAL)
    const kept = listed({ rarity: [5, 2], origin: ["craft", "tubby"] }).map(r => r.id)
    const fits = CODEX.filter(
      e => (e.info.rarity === 5 || e.info.rarity === 2) && e.origin !== "other",
    )
    expect(kept).toEqual(fits.map(e => e.id))
    expect(kept.length).toBeGreaterThan(0)
  })

  it("lists what goes both indoors and outdoors under either", () => {
    const both = first(e => e.indoor && e.outdoor)
    for (const place of ["indoor", "outdoor"] as const) {
      expect(listed({ place: [place] }).some(r => r.id === both.id)).toBe(true)
    }
    expect(listed({ place: ["indoor"] }).length).toBeLessThan(CODEX.length)
  })
})
