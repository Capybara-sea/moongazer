// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import {
  FISHING_GOODS,
  FISHING_REGIONS,
  type FishingFilter,
  type FishingRegion,
  fishingView,
  listedFishing,
} from "./fishing"

const good = (kind: string) => {
  const found = FISHING_GOODS.find(g => g.kind === kind)
  if (!found) throw new Error(`the bundled table has no ${kind}`)
  return found
}
const formula = good("formula")
const blueprint = good("blueprint")
const weapon = good("weapon")
const rod = good("item")
const refiner = FISHING_GOODS.find(g => g.weapon === weapon.key)
const anywhere = FISHING_GOODS.find(g => g.city === undefined)
if (!refiner || !anywhere) throw new Error("the bundled table lacks a refiner or a shared good")

const view = (fields: Record<string, unknown>) =>
  fishingView(parseAccount({ format: "GOOD", ...fields }))
/** An account all of whose parts were read, with a bag of one thing no good is or takes. */
const read = (fields: {
  materials?: Record<string, number>
  weapons?: object[]
  blueprints?: number[]
  formulas?: number[]
}) => {
  const found = view({
    materials: { Mora: 1, ...fields.materials },
    weapons: [{ key: "DullBlade", refinement: 1 }, ...(fields.weapons ?? [])],
    gi_collections: {
      blueprints: fields.blueprints ?? [],
      crafting: { crafting: fields.formulas ?? [] },
    },
  })
  if (!found) throw new Error("nothing was read")
  return found
}
const rowOf = (of: ReturnType<typeof read>, { key }: { key: string }) =>
  of.rows.find(r => r.good.key === key)
const fishFor = (of: { cost: { key: string; count: number }[] }, times = 1) =>
  Object.fromEntries(of.cost.map(({ key, count }) => [key, count * times]))

describe("the fishing goods' table", () => {
  it("has each good once, what every region has only as one of no region", () => {
    expect(new Set(FISHING_GOODS.map(g => g.key)).size).toBe(FISHING_GOODS.length)
    expect(FISHING_GOODS.length).toBeGreaterThanOrEqual(32)
    expect(FISHING_REGIONS.length).toBeGreaterThanOrEqual(8)
    expect(FISHING_GOODS.filter(g => g.city === undefined)).toEqual([anywhere])
  })
})

describe("fishingView", () => {
  it("has nothing for a snapshot with none of the parts", () => {
    expect(view({})).toBeUndefined()
  })

  it("tells what was exchanged by what is left of it", () => {
    const none = read({})
    expect(none.done).toBe(0)
    expect(none.rows.every(r => r.status === "short" && r.had === 0)).toBe(true)
    const found = read({
      materials: { [rod.key]: 1, [anywhere.key]: 1 },
      weapons: [{ key: weapon.key, refinement: 1 }],
      blueprints: [blueprint.id ?? 0],
      formulas: [formula.id ?? 0],
    })
    for (const of of [rod, anywhere, weapon, blueprint, formula]) {
      expect(rowOf(found, of)?.status).toBe("done")
    }
    expect(found.done).toBe(5)
  })

  it("counts a formula or blueprint still in the bag as exchanged", () => {
    const found = read({ materials: { [formula.key]: 1, [blueprint.key]: 1 } })
    expect(rowOf(found, formula)?.status).toBe("done")
    expect(rowOf(found, blueprint)?.status).toBe("done")
  })

  it("counts refinement materials used on the most refined weapon and left in the bag", () => {
    const had = (refinements: number[], bag: number) =>
      rowOf(
        read({
          materials: { [refiner.key]: bag },
          weapons: refinements.map(refinement => ({ key: weapon.key, refinement })),
        }),
        refiner,
      )?.had
    expect(had([], 0)).toBe(0)
    expect(had([], 2)).toBe(2)
    expect(had([3], 1)).toBe(3)
    expect(had([1, 4], 0)).toBe(3)
    expect(had([5], 1)).toBe(refiner.limit)
  })

  it("is ready with fish for one, and sums the fish all the rest still lack", () => {
    const found = read({
      materials: fishFor(refiner),
      weapons: [{ key: weapon.key, refinement: 2 }],
    })
    expect(rowOf(found, refiner)).toMatchObject({ status: "ready", had: 1 })
    for (const { key, count } of refiner.cost) {
      const others = FISHING_GOODS.filter(g => g !== refiner && g !== weapon)
        .flatMap(g => g.cost.filter(c => c.key === key).map(c => c.count * g.limit))
        .reduce((sum, n) => sum + n, 0)
      expect(found.fish.find(f => f.key === key)).toEqual({
        key,
        need: count * (refiner.limit - 1) + others,
        have: count,
      })
    }
    const lacking = found.fish.map(f => f.need - f.have)
    expect(lacking).toEqual(lacking.toSorted((a, b) => b - a))
  })

  it("leaves out the fish there are enough of", () => {
    const [enough, ...others] = read({}).fish
    if (!enough) throw new Error("the bundled table takes no fish")
    const found = read({ materials: { [enough.key]: enough.need } })
    expect(found.fish.map(f => f.key).toSorted()).toEqual(others.map(f => f.key).toSorted())
  })

  it("does not take a missing part of the snapshot for one not exchanged", () => {
    const noLists = view({ materials: { Mora: 1 }, weapons: [{ key: "DullBlade" }] })
    if (!noLists) throw new Error("nothing was read")
    expect(rowOf(noLists, formula)).toMatchObject({ status: "notRead", had: undefined })
    expect(rowOf(noLists, blueprint)?.status).toBe("notRead")
    expect(rowOf(noLists, rod)?.status).toBe("short")
    expect(noLists.notRead).toBe(
      FISHING_GOODS.filter(g => g.kind === "formula" || g.kind === "blueprint").length,
    )
    const noBag = view({ weapons: [{ key: weapon.key, refinement: 1 }] })
    if (!noBag) throw new Error("nothing was read")
    expect(noBag.done).toBe(1)
    expect(rowOf(noBag, rod)?.status).toBe("notRead")
    expect(rowOf(noBag, refiner)?.status).toBe("notRead")
    expect(noBag.fish).toEqual([])
  })
})

describe("listedFishing", () => {
  const found = read({
    materials: { [rod.key]: 1, ...fishFor(formula) },
    formulas: [formula.id ?? 0],
  })

  it("keeps a region's, or what every region has", () => {
    const keysOf = (region: FishingRegion) => listedFishing(found, region, [], "").map(r => r.good)
    for (const { id } of FISHING_REGIONS) {
      expect(keysOf(id)).toEqual(FISHING_GOODS.filter(g => g.city === id))
    }
    expect(keysOf("any")).toEqual([anywhere])
  })

  it("keeps those not exchanged, exchanged, or those there are fish for", () => {
    expect(listedFishing(found, null, [], "")).toHaveLength(FISHING_GOODS.length)
    expect(listedFishing(found, null, ["todo"], "")).toHaveLength(FISHING_GOODS.length - 2)
    expect(listedFishing(found, null, ["done"], "")).toHaveLength(2)
    const ready = listedFishing(found, null, ["ready"], "")
    expect(ready).toHaveLength(found.ready)
    expect(ready.length).toBeGreaterThan(0)
    expect(ready.every(r => r.status === "ready")).toBe(true)
  })

  it("keeps what any of several filters does, each once where they overlap", () => {
    const goods = (...filters: FishingFilter[]) =>
      listedFishing(found, null, filters, "").map(r => r.good)
    expect(goods("todo", "ready")).toEqual(goods("todo"))
    expect(goods("ready", "done")).toHaveLength(found.ready + 2)
    expect(goods("todo", "done")).toEqual(goods())
    const [region] = FISHING_REGIONS
    if (!region) throw new Error("the bundled table has no region")
    expect(listedFishing(found, region.id, ["ready", "done"], "").map(r => r.good)).toEqual(
      goods("ready", "done").filter(g => g.city === region.id),
    )
  })

  it("searches the goods' names and their fish", () => {
    const name = rowOf(found, weapon)?.name ?? ""
    expect(listedFishing(found, null, [], ` ${name} `).map(r => r.good)).toEqual([weapon])
    const fish = rowOf(found, weapon)?.fish[0]
    const takers = FISHING_GOODS.filter(g => g.cost.some(c => c.key === fish?.key))
    expect(listedFishing(found, null, [], fish?.name ?? "").map(r => r.good)).toEqual(takers)
  })
})
