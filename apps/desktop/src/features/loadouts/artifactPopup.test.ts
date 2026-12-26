// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { updateInventory } from "@/domain/artifactInventory"
import { flower, profile } from "@/domain/loadouts/fixtures/artifacts"
import { text } from "@/i18n"
import type { Batch, Changed } from "@/lib/backend/sync"
import { inventoryPopup } from "./artifactPopup"

vi.mock("@/lib/route", () => ({ navigate: vi.fn() }))

const t = text.loadouts
const at = Date.UTC(2026, 11, 4, 10 - 8)
const source = { loginAt: at - 2000, session: 7, artifactsAt: at }
const owner = "Aino"
const base = { ...flower, guid: "worn", location: owner }
const seed = { ...flower, guid: "seed", level: 0, rolls: "03142434" }
const data = {
  artifacts: [seed, base],
  characters: [owner],
  settings: { team: [], overrides: { [owner]: profile } },
  borrow: false,
}
function change(path: string[], before: unknown, after: unknown): Changed {
  return { path: ["artifacts", ...path], before, after, key: null }
}
function batch(...changes: Changed[]): Batch {
  return { at, session: source.session, changes }
}

it("shows one real roll after the batch updates the inventory, with consumed fodder counted separately", () => {
  const delta = batch(
    change(["seed", "level"], 0, 4),
    change(["seed", "gi_rolls"], "03142434", "0314243414"),
    change(
      ["seed", "substats"],
      seed.substats,
      seed.substats.with(1, { key: "critDMG_", value: 23.31 }),
    ),
    change(["fodder"], {}, null),
  )
  const result = updateInventory(
    { uid: 1, session: 7, takenAt: at - 500 },
    [...data.artifacts, { ...seed, guid: "fodder" }],
    undefined,
    1,
    delta,
  )
  if (!result) throw new Error("missing inventory")
  const next = { ...data, artifacts: result.items }
  const popup = inventoryPopup(next, delta, source, at, true)
  expect(popup?.kind).toBe("update")
  expect(popup?.title).toBe(t.enhanced)
  expect(popup?.summary).toBe(t.popupCounts(0, 1, 1))
  expect(popup?.detail).toContain("+0 → +4")
  expect(popup?.detail).toContain("+7.8%")
  expect(inventoryPopup(next, delta, source, at, false)).toBeUndefined()
})

it("checks the entire drop batch for an upgrade and ignores characters outside the roster", () => {
  const weak = { ...seed, guid: "weak", setKey: "B" }
  const reference = { ...base, substats: [{ key: "critRate_", value: 3.5 }], rolls: undefined }
  const next = { ...data, artifacts: [weak, reference, seed] }
  const delta = batch(change(["weak"], null, { rarity: 5 }), change(["seed"], null, { rarity: 5 }))
  const popup = inventoryPopup(next, delta, source, at, false)
  expect(popup?.kind).toBe("potential")
  expect(popup?.summary).toBe(t.popupCounts(2, 0, 0))
  expect(popup?.detail).toContain(t.overlayChance)
  expect(inventoryPopup({ ...next, characters: [] }, delta, source, at, false)).toBeUndefined()
})

it("uses locks and removals for diagnostics but never replays stale, unrelated or unsynced events", () => {
  const lock = batch(change(["seed", "lock"], false, true))
  const popup = inventoryPopup(data, lock, source, at, true)
  expect(popup?.title).toBe(t.popupLocked)
  const removal = batch(change(["fodder"], {}, null))
  expect(inventoryPopup(data, removal, source, at, true)?.summary).toBe(t.popupCounts(0, 0, 1))
  expect(inventoryPopup(data, lock, source, at, false)).toBeUndefined()
  expect(inventoryPopup(data, undefined, source, at, true)).toBeUndefined()
  expect(inventoryPopup(data, lock, source, at + 6000, true)).toBeUndefined()
  expect(
    inventoryPopup(
      data,
      batch({ path: ["materials", "x"], before: 0, after: 1, key: null }),
      source,
      at,
      true,
    ),
  ).toBeUndefined()
  for (const patch of [
    { session: 9 },
    { loginAt: null },
    { loginAt: at + 5 },
    { artifactsAt: at - 1 },
  ])
    expect(inventoryPopup(data, lock, { ...source, ...patch }, at, true)).toBeUndefined()
})
