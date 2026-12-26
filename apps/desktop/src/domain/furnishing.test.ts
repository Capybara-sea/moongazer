// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import {
  byCharacter,
  COMPANION_PRIMOGEMS,
  COMPANION_TOTAL,
  FURNISHING_SETS,
  furnishingInfo,
  furnishingView,
  isOwned,
  type SetRow,
  setsNeed,
  type UnitRow,
} from "./furnishing"

// A gift set with two companions, and a set with something to make and something to buy.
const gift = FURNISHING_SETS.find(s => s.companions.length >= 2)
const mixed = FURNISHING_SETS.find(s => {
  const kinds = s.units.map(([id = 0]) => furnishingInfo(id))
  return kinds.some(f => f?.recipe) && kinds.some(f => !f?.recipe)
})
if (!gift || !mixed) throw new Error("the bundled table has no such sets")
const [first, second] = gift.companions
if (!first || !second) throw new Error("the gift set has fewer than two companions")

function account(fields: Record<string, unknown>) {
  return parseAccount({ format: "GOOD", ...fields })
}

describe("the furnishing sets table", () => {
  it("has the 79 gift sets only, each with a companion", () => {
    expect(FURNISHING_SETS.length).toBeGreaterThanOrEqual(79)
    expect(FURNISHING_SETS.every(s => s.companions.length > 0)).toBe(true)
    expect(COMPANION_TOTAL).toBeGreaterThanOrEqual(232)
    expect(COMPANION_PRIMOGEMS).toBe(20)
  })
})

describe("furnishingView", () => {
  it("counts the sets learned, and the companions' rewards by who is owned", () => {
    const view = furnishingView(
      account({
        characters: [{ key: first.character, level: 1 }],
        gi_collections: {
          furnishingSets: [gift.id, 31],
          companionRewards: [second.event],
        },
      }),
    )
    const row = view.rows.find(r => r.info.id === gift.id)
    expect(view.learned).toBe(1)
    expect(row?.companions.find(c => c.event === first.event)?.status).toBe("claimable")
    expect(row?.companions.find(c => c.event === second.event)?.status).toBe("claimed")
    expect(view.claimed).toBe(1)
    expect(view.claimable).toBeGreaterThanOrEqual(1)
    expect(view.bag).toBe(false)
    expect(view.whole).toBeUndefined()
  })

  it("tells what the bag lacks and how each lacking piece is come by", () => {
    const made = mixed.units.find(([id = 0]) => furnishingInfo(id)?.recipe)
    const [madeId = 0] = made ?? []
    const furnishings = Object.fromEntries(mixed.units.map(([id = 0, need = 0]) => [id, need]))
    furnishings[madeId] = 0
    const view = furnishingView(
      account({
        gi_collections: { blueprints: [madeId] },
        mg_furnishings: furnishings,
      }),
    )
    const row = view.rows.find(r => r.info.id === mixed.id)
    const unit = row?.units.find(u => u.id === madeId)
    expect(unit?.getting).toBe("craft")
    expect(unit?.short).toBe(unit?.need)
    expect(row?.short).toEqual({ kinds: 1, pieces: unit?.need, buy: 0, blueprint: 0 })
    const recipe = furnishingInfo(madeId)?.recipe ?? {}
    expect(row?.materials.map(m => m.key).sort()).toEqual(Object.keys(recipe).sort())
    expect(view.bag).toBe(true)
    expect(view.craftable).toBeGreaterThanOrEqual(1)
  })

  it("buys what Tubby sells and no blueprint teaches, though the game has a recipe", () => {
    const untaught = ([id = 0]: number[]) => furnishingInfo(id)?.untaught
    const set = FURNISHING_SETS.find(s => s.units.some(untaught))
    const [id = 0, need = 0] = set?.units.find(untaught) ?? []
    const price = furnishingInfo(id)?.price ?? 0
    expect(furnishingInfo(id)?.recipe).toBeDefined()
    expect(price).toBeGreaterThan(0)
    // The bag holds the rest of the set, so only this one is lacking.
    const rest = set?.units.filter(([unit]) => unit !== id) ?? []
    const view = furnishingView(
      account({
        gi_collections: { furnishingSets: [set?.id], blueprints: [] },
        mg_furnishings: Object.fromEntries(rest.map(([unit = 0, count = 0]) => [unit, count])),
      }),
    )
    const row = view.rows.find(r => r.info.id === set?.id)
    expect(row?.units.find(u => u.id === id)?.getting).toBe("buy")
    expect(row?.short).toEqual({ kinds: 1, pieces: need, buy: 1, blueprint: 0 })
    expect(row?.coins).toEqual({ cost: price * need, other: 0 })
    expect(row?.materials).toEqual([])
  })

  it("holds the bag's Realm Currency, not the realm's", () => {
    const gi_tasks = { realm: { value: 450, limit: 2_400 } }
    const held = furnishingView(account({ gi_tasks, materials: { RealmCurrency: 7_000 } }))
    expect(held.coins).toBe(7_000)
    expect(furnishingView(account({ gi_tasks })).coins).toBeUndefined()
  })

  it("prices the whole set's making without the bag's counts, for learned blueprints only", () => {
    const blueprints = mixed.units.map(([id = 0]) => id)
    const learned = furnishingView(account({ gi_collections: { blueprints } }))
    const row = learned.rows.find(r => r.info.id === mixed.id)
    expect(row?.short).toBeUndefined()
    expect(row?.units.every(u => u.have === undefined)).toBe(true)
    expect(row?.materials.length).toBeGreaterThan(0)
    const none = furnishingView(account({})).rows.find(r => r.info.id === mixed.id)
    expect(none?.materials).toEqual([])
  })
})

describe("byCharacter", () => {
  it("lists every companion with each set's status, the most left to claim first", () => {
    const owned = [first.character, second.character]
    const view = furnishingView(
      account({
        characters: owned.map(key => ({ key, level: 1 })),
        gi_collections: { companionRewards: [second.event] },
      }),
    )
    const people = byCharacter(view.rows)
    const status = (character: string) =>
      people.find(p => p.character === character)?.sets.find(s => s.info.id === gift.id)?.status
    expect(status(first.character)).toBe("claimable")
    expect(status(second.character)).toBe("claimed")
    expect(people.filter(isOwned).map(p => p.character)).toEqual(
      people.slice(0, owned.length).map(p => p.character),
    )
    expect(people.reduce((sum, p) => sum + p.claimable, 0)).toBe(view.claimable)
    expect(people[0]?.claimable).toBeGreaterThanOrEqual(people[1]?.claimable ?? 0)
  })
})

describe("setsNeed", () => {
  const unit = (id: number, need: number, have: number): UnitRow => ({
    id,
    info: { name: "", rarity: 1, types: [] },
    need,
    getting: "craft",
    have,
  })
  const row = (units: UnitRow[]): SetRow => ({
    info: gift,
    learned: true,
    units,
    companions: [],
    claimable: 1,
    materials: [],
    coins: { cost: 0, other: 0 },
  })

  it("takes each furnishing at the most one set needs", () => {
    const rows = [row([unit(1, 2, 1), unit(2, 1, 1)]), row([unit(1, 3, 1)])]
    const need = setsNeed(rows, true, new Map())
    expect(need.lacking).toBe(1)
    expect(need.items.map(u => [u.id, u.need, u.short, u.sets.length])).toEqual([
      [1, 3, 2, 2],
      [2, 1, 0, 1],
    ])
  })

  it("leaves the shortage out without the bag's counts", () => {
    expect(setsNeed([row([unit(1, 2, 0)])], false, new Map()).lacking).toBeUndefined()
  })

  it("costs making the lacking pieces of learned blueprints, the most lacking first", () => {
    const made = (id: number, need: number, have: number, getting: UnitRow["getting"]) => ({
      ...unit(id, need, have),
      getting,
      info: { name: "", rarity: 1, types: [], recipe: { FakeWood: 2, FakeDye: 1 } },
    })
    const rows = [row([made(1, 3, 1, "craft"), made(2, 1, 1, "craft"), made(3, 4, 0, "blueprint")])]
    const bag = new Map([
      ["FakeWood", 1],
      ["FakeDye", 5],
    ])
    expect(setsNeed(rows, true, bag).materials).toEqual([
      { key: "FakeWood", need: 4, have: 1 },
      { key: "FakeDye", need: 2, have: 5 },
    ])
  })

  it("prices what Tubby sells of the lacking, and counts what he does not", () => {
    const sold = (id: number, need: number, have: number, getting: UnitRow["getting"]) => ({
      ...unit(id, need, have),
      getting,
      info: { name: "", rarity: 1, types: [], price: 20, blueprintPrice: 100 },
    })
    const rows = [
      row([
        sold(1, 3, 1, "buy"),
        sold(2, 2, 0, "blueprint"),
        sold(3, 2, 0, "craft"),
        sold(4, 1, 1, "buy"),
        unit(5, 1, 0),
        { ...unit(6, 1, 0), getting: "buy" },
      ]),
    ]
    expect(setsNeed(rows, true, new Map()).coins).toEqual({ cost: 140, other: 1 })
  })
})
