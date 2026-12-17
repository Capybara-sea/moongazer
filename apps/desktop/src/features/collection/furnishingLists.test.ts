// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "@/domain/account"
import { FURNISHING_SETS, furnishingView } from "@/domain/furnishing"
import type { GettingFilter, SetPlace } from "@/stores/realmListStore"
import { keptSets, listedCount, nothingKept, viewTotals } from "./furnishingLists"

const [learned, other] = FURNISHING_SETS
const companion = learned?.companions[0]
if (!learned || !other || !companion) throw new Error("the bundled table has no sets")

const view = furnishingView(
  parseAccount({
    format: "GOOD",
    characters: [{ key: companion.character, level: 1 }],
    gi_collections: { furnishingSets: [learned.id] },
    mg_furnishings: { 1: 1 },
  }),
)
const none = new Map<string, number>()

describe("the furnishing sets' filter", () => {
  it("picks the sets, with only the companions to claim when asked for those", () => {
    expect(keptSets(view.rows, "all")).toHaveLength(FURNISHING_SETS.length)
    const open = keptSets(view.rows, "notLearned")
    expect(open).toHaveLength(FURNISHING_SETS.length - 1)
    expect(open.some(row => row.info.id === learned.id)).toBe(false)
    const claimable = keptSets(view.rows, "claimable")
    expect(claimable.flatMap(row => row.companions.map(c => c.character))).toEqual(
      claimable.map(() => companion.character),
    )
  })

  it("narrows every view, against what the view has in all", () => {
    const totals = viewTotals(view, none)
    for (const of of ["sets", "characters", "furnishings"] as const) {
      const count = (sets: "all" | "claimable") =>
        listedCount(view, none, of, {
          sets,
          onlyShort: false,
          query: "",
          place: [],
          getting: [],
        })
      expect(count("all")).toBe(totals[of])
      expect(count("claimable")).toBeLessThan(totals[of])
      expect(count("claimable")).toBeGreaterThan(0)
    }
  })

  it("keeps the sets of the place, and the furnishings come by as the column picks", () => {
    const count = (place: SetPlace[], getting: GettingFilter[]) => ({
      sets: listedCount(view, none, "sets", {
        sets: "all",
        onlyShort: false,
        query: "",
        place,
        getting,
      }),
      furnishings: listedCount(view, none, "furnishings", {
        sets: "all",
        onlyShort: false,
        query: "",
        place,
        getting,
      }),
    })
    const totals = viewTotals(view, none)
    expect(count(["indoor"], []).sets + count(["outdoor"], []).sets).toBe(totals.sets)
    expect(count(["indoor", "outdoor"], []).sets).toBe(totals.sets)
    expect(count(["indoor"], []).furnishings).toBe(totals.furnishings)
    const notLearned = count([], ["blueprint"]).furnishings
    expect(notLearned + count([], ["buy"]).furnishings).toBe(totals.furnishings)
    expect(count([], ["buy", "blueprint"]).furnishings).toBe(totals.furnishings)
    expect(notLearned).toBeGreaterThan(0)
  })

  it("says why it keeps nothing only when nothing is left", () => {
    expect(nothingKept(view, "claimable")).toBeUndefined()
    expect(nothingKept({ ...view, claimable: 0 }, "claimable")).toBeDefined()
    expect(nothingKept(view, "notLearned")).toBeUndefined()
  })
})
