// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { Batch, Changed } from "@/lib/backend/sync"
import { updateInventory } from "./artifactInventory"
import type { Artifact } from "./good"

const flower: Artifact = {
  slotKey: "flower",
  setKey: "A",
  mainStatKey: "hp",
  rarity: 5,
  level: 0,
  location: "",
  lock: false,
  astralMark: false,
  elixirCrafted: false,
  substats: [
    { key: "critRate_", value: 3.5 },
    { key: "critDMG_", value: 7.77 },
    { key: "atk_", value: 5.83 },
    { key: "eleMas", value: 23.31 },
  ],
  unactivatedSubstats: [],
}

const snapshot = { uid: 1, session: 10, takenAt: 100 }
const base = { ...flower, level: 0, guid: "seed", rolls: "03142434" }
const bag = [base, { ...base, guid: "fodder" }]
function change(id: string, field: string, after: unknown): Changed {
  return { path: ["artifacts", id, ...(field ? [field] : [])], after, before: null, key: null }
}
const batch: Batch = {
  at: 101,
  session: 10,
  changes: [
    change("seed", "gi_rolls", "0314243414"),
    change("seed", "substats", base.substats.with(1, { key: "critDMG_", value: 23.3 })),
    change("seed", "level", 4),
    change("fodder", "", null),
    change("new", "", { ...base, gi_guid: "new", gi_rolls: base.rolls }),
  ],
}
it("publishes drops, rolls and deletions together and composes two updates before the next snapshot", () => {
  const first = updateInventory(snapshot, bag, undefined, 1, batch)
  expect(first?.items).toHaveLength(2)
  expect(first?.items[0]?.level).toBe(4)
  expect(first?.items[0]?.substats[1]?.value).toBeCloseTo(23.3)
  expect(first?.items[0]?.rolls).toHaveLength(10)
  expect(first?.items[1]?.guid).toBe("new")
  const second = updateInventory(snapshot, bag, first, 1, {
    ...batch,
    at: 102,
    changes: [change("new", "lock", true)],
  })
  expect(second?.items[0]?.level).toBe(4)
  expect(second?.items[1]?.lock).toBe(true)
  expect(first?.items[1]?.lock).toBe(false)
  expect(bag[0]?.level).toBe(0)
  expect(updateInventory(snapshot, bag, second, 1, batch)).toBe(second)
})
it("never patches a different session, an old snapshot or an unkeyed item", () => {
  expect(updateInventory(snapshot, bag, undefined, 2, batch)).toBeUndefined()
  for (const bad of [
    { session: undefined },
    { session: 9 },
    { at: 100 },
    { changes: [change("missing", "level", 8)] },
    { changes: [change("bad", "", { ...base, gi_guid: "other" })] },
    { changes: [{ ...change("seed", "", null), path: ["artifacts"] }] },
  ]) {
    expect(updateInventory(snapshot, bag, undefined, 1, { ...batch, ...bad })).toBeUndefined()
  }
  expect(updateInventory(snapshot, [base, base], undefined, 1, batch)).toBeUndefined()
  expect(updateInventory(snapshot, [flower], undefined, 1, batch)).toBeUndefined()
})

it("waits for a complete snapshot after missing a roll during a reconnect", () => {
  const lock = { ...batch, at: 102, changes: [change("seed", "lock", true)] }
  expect(updateInventory(snapshot, bag, undefined, 1, lock, [batch])).toBeUndefined()
  const updated = [{ ...base, level: 4 }]
  const next = updateInventory({ ...snapshot, takenAt: 101 }, updated, undefined, 1, lock, [batch])
  expect(next?.items[0]?.level).toBe(4)
  expect(next?.items[0]?.lock).toBe(true)
})

it("discards an incomplete overlay until the snapshot covers every rejected edit", () => {
  const first = updateInventory(snapshot, bag, undefined, 1, batch)
  const bad = { ...batch, at: 102, changes: [change("missing", "level", 8)] }
  const rejected = updateInventory(snapshot, bag, first, 1, bad, [batch])
  expect(rejected).toBeUndefined()
  const lock = { ...batch, at: 103, changes: [change("new", "lock", true)] }
  const history = [batch, bad]
  const items = first?.items ?? []
  const behind = { ...snapshot, takenAt: 101 }
  expect(updateInventory(behind, items, rejected, 1, lock, history)).toBeUndefined()
  const current = { ...snapshot, takenAt: 103 }
  const later = { ...lock, at: 105 }
  const other = { ...lock, at: 104, session: 20 }
  const next = updateInventory(current, items, undefined, 1, later, [...history, lock, other])
  expect(next?.items[1]?.lock).toBe(true)
})
