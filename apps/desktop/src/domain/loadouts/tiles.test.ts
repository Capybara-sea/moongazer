// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { PanelRead, TileRect } from "@/lib/backend/enhancement"
import { flower } from "./fixtures/artifacts"
import { panelIndex } from "./panel"
import { selectionReader, tileOrder } from "./tiles"

const first: TileRect = [0.02, 0.15, 0.065, 0.14]
const second: TileRect = [0.1, 0.15, 0.065, 0.14]
const third: TileRect = [0.18, 0.15, 0.065, 0.14]
const panel: PanelRead = {
  list: true,
  view: "artifact",
  slot: 0,
  set: 0,
  main: 0,
  stats: [0, 1, 2, 3],
  character: null,
  size: [1920, 1080],
  grid: [first, second, third],
  active: 0,
}
const other = { ...panel, active: 1, stats: [0, 1, 2, 4] }
const goal = { index: 1 }
const another = { index: 0 }

function known() {
  const order = tileOrder()
  order.observe(panel, "Test", goal, 1, 200)
  order.observe(panel, "Test", goal, 1, 700)
  return order
}

it("requires two stable reads and uses the selected border even at index zero", () => {
  const { observe } = tileOrder()
  expect(observe(panel, "Test", goal, 1, 200).marker).toBeUndefined()
  const green = observe({ ...panel, stats: [2, 0, 3, 1] }, "Test", goal, 1, 700)
  expect(green.confirmed).toBe(true)
  expect(green.checked).toBe(1)
  expect(green.position).toBe(0)
  expect(green.marker?.rects[0]).toBe(first)
  expect(green.marker?.expires).toBeGreaterThan(700)
  expect(observe(other, "Test", another, 1, 1200).marker).toBeUndefined()
  const amber = observe(other, "Test", another, 1, 1600)
  expect(amber.confirmed).toBe(false)
  expect(amber.marker?.rects[0]).toBe(first)
  expect(amber.checked).toBe(2)
  expect(observe(other, "Test", another, 1, 2000).checked).toBe(2)
})

it("keeps a unique detail match through grid noise without guessing a tile", () => {
  const read = selectionReader()
  const order = known()
  read(panel, "Test", goal, 1000)
  const missing = { ...panel, grid: [], active: null }
  expect(read(missing, "Test", goal, 1500)).toBe("verified")
  expect(order.observe(missing, "Test", goal, 1, 1500).marker).toBeUndefined()
  expect(read(panel, "Test", goal, 2000)).toBe("verified")
  const shorter = { ...panel, grid: [first, second] }
  expect(read(shorter, "Test", goal, 2400)).toBe("verified")
  expect(order.observe(shorter, "Test", goal, 1, 2400).marker).toBeUndefined()
  expect(read({ ...panel, active: 1 }, "Test", goal, 2600)).toBeUndefined()
  expect(read(other, "Test", another, 2900)).toBeUndefined()
  expect(read(other, "Test", another, 3200)).toBe("verified")
})

it("anchors a pulsing outline but clears it when the list moves", () => {
  const order = known()
  const pulse: TileRect = [0.019, 0.149, 0.067, 0.142]
  const sample = { ...panel, grid: [pulse, second, third] }
  expect(order.observe(sample, "Test", goal, 1, 1200).marker?.rects[0]).toBe(first)
  const moved: TileRect = [0.019, 0.13, 0.067, 0.142]
  const scroll = { ...panel, grid: [moved, second, third] }
  expect(order.observe(scroll, "Test", goal, 1, 1600).marker).toBeUndefined()
  expect(order.observe(scroll, "Test", goal, 1, 2000).marker?.rects[0]).toBe(moved)
})

it("can verify a full detail panel without inferring a tile or carrying the result into a list", () => {
  const { match } = panelIndex([flower], [])
  const read = selectionReader()
  const details = { ...panel, list: false, grid: [], active: null }
  const focus = match(details)
  expect(read(details, "Test", focus, 1000)).toBeUndefined()
  expect(read(details, "Test", focus, 1500)).toBe("verified")
  expect(tileOrder().observe(details, "Test", focus, 0, 1500, true).marker).toBeUndefined()
  expect(read({ ...details, list: true }, "Test", focus, 2000)).toBeUndefined()
  const partial = { ...details, stats: [0, 1, 2] }
  expect(read(partial, "Test", match(partial), 2500)).toBeUndefined()
  expect(read(partial, "Test", match(partial), 3000)).toBeUndefined()
  const inventory = { ...details, view: "inventory" as const }
  expect(read(inventory, "Test", focus, 3500)).toBeUndefined()
  expect(read(inventory, "Test", focus, 4000)).toBeUndefined()
})

it("can preview one missing field without authorizing an outline or a confirmed selection", () => {
  const { match } = panelIndex([flower], [])
  const read = selectionReader()
  const order = tileOrder()
  const partial = { ...panel, stats: [0, 1, 3] }
  for (const sample of [partial, { ...panel, main: null }, { ...panel, set: null }]) {
    const focus = match(sample)
    expect(focus.possible).toBe(0)
    expect(focus.index).toBeUndefined()
    expect(order.observe(sample, "Test", focus, 0, 900, true).marker).toBeUndefined()
  }
  expect(read(partial, "Test", match(partial), 1000)).toBeUndefined()
  expect(read(partial, "Test", match(partial), 1500)).toBe("preview")
  expect(read(panel, "Test", match(panel), 2000)).toBe("preview")
  expect(read(panel, "Test", match(panel), 2500)).toBe("verified")
  expect(read(partial, "Test", match(partial), 3000)).toBe("held")
  expect(read(other, "Test", match(other), 3500)).toBeUndefined()
  expect(read(panel, "Test", match(panel), 4000)).toBeUndefined()
  expect(read(panel, "Other", match(panel), 4300)).toBeUndefined()
  expect(read(panel, "Other", match(panel), 8000)).toBeUndefined()
  expect(read(null, undefined, {}, 8100)).toBeUndefined()
  expect(read(panel, "Other", match(panel), 8200)).toBeUndefined()
})

it("bridges intermittent OCR loss only on a verified, stationary, compatible tile", () => {
  const { match } = panelIndex([flower], [])
  const short = { ...panel, stats: [0, 1, 2] }
  const confirmed = () => {
    const read = selectionReader()
    read(panel, "Test", match(panel), 1000)
    expect(read(panel, "Test", match(panel), 1500)).toBe("verified")
    return read
  }
  const read = confirmed()
  for (let at = 2000; at <= 9000; at += 1000) {
    expect(read(short, "Test", match(short), at)).toBe("held")
    expect(read(panel, "Test", match(panel), at + 500)).toBe("verified")
  }
  expect(read(short, "Test", match(short), 10600)).toBe("held")
  expect(read(short, "Test", match(short), 11200)).toBe("preview")
  for (const change of [
    { active: 1 },
    { active: null },
    { set: 1 },
    { main: 1 },
    { slot: 1 },
    { grid: [third, second, first] },
    { stats: [0, 1, 42] },
    { list: false },
  ]) {
    const sample = { ...short, ...change }
    expect(confirmed()(sample, "Test", match(sample), 2000)).toBeUndefined()
  }
  expect(confirmed()(short, "Other", match(short), 2000)).toBeUndefined()
  expect(confirmed()(short, "Test", { ambiguous: true }, 2000)).toBeUndefined()
  expect(confirmed()(null, undefined, {}, 2000)).toBeUndefined()
})

it("requires unique partial evidence and never fills two blanks or overwrites a conflict", () => {
  const { match } = panelIndex([flower], [])
  for (const sample of [
    { ...panel, stats: [0, 1] },
    { ...panel, main: null, stats: [0, 1, 2] },
    { ...panel, slot: null },
    { ...panel, set: null, main: null },
    { ...panel, stats: [0, 1, 42] },
  ]) {
    expect(match(sample).possible).toBeUndefined()
    expect(match(sample).index).toBeUndefined()
  }
  const twins = panelIndex([flower, { ...flower, level: 0 }], [])
  const ambiguous = twins.match({ ...panel, stats: [0, 1, 2] })
  expect(ambiguous.ambiguous).toBe(true)
  expect(ambiguous.possible).toBeUndefined()
  const read = selectionReader()
  const short = { ...panel, active: null, stats: [0, 1, 2] }
  read(short, "Test", match(short), 1000)
  expect(read(short, "Test", match(short), 1500)).toBeUndefined()
  const full = { ...panel, active: null }
  read(full, "Test", match(full), 2000)
  expect(read(full, "Test", match(full), 2500)).toBe("verified")
})

it("remembers a checked tile without a recommendation and never outlines a reserve", () => {
  const result = tileOrder().observe(panel, "Test", goal, undefined, 1200, true)
  expect(result.checked).toBe(1)
  expect(result.marker).toBeUndefined()
  expect(result.confirmed).toBe(false)
})

it("keeps an exact match while a pending fourth row appears and disappears", () => {
  const pending = {
    ...flower,
    level: 0,
    substats: flower.substats.slice(0, 3),
    unactivatedSubstats: flower.substats.slice(3),
  }
  const { match, candidates } = panelIndex([pending], [])
  const combo = candidates("flower")[0]
  if (combo?.pending === undefined) throw new Error("missing fixture")
  const active = { ...panel, stats: combo.stats }
  const revealed = { ...panel, stats: [...combo.stats, combo.pending] }
  const read = selectionReader()
  const order = tileOrder()
  read(active, "Test", match(active), 1000)
  order.observe(active, "Test", match(active), 0, 1000)
  expect(read(revealed, "Test", match(revealed), 1500)).toBe("verified")
  expect(order.observe(revealed, "Test", match(revealed), 0, 1500).confirmed).toBe(true)
  expect(read(active, "Test", match(active), 2000)).toBe("verified")
})

it("never infers positions from inventory order or a partially matched selection", () => {
  const { observe } = tileOrder()
  observe(other, "Test", another, 1, 200)
  expect(observe(other, "Test", another, 1, 700).marker).toBeUndefined()
  for (const change of [
    { list: false },
    { active: null },
    { active: 3 },
    { slot: null },
    { main: null },
    { stats: [1, 2] },
    { set: null },
    { view: "inventory" as const },
  ]) {
    const read = { ...panel, ...change }
    observe(read, "Test", goal, 1, 800)
    expect(observe(read, "Test", goal, 1, 900).marker).toBeUndefined()
  }
  expect(observe(panel, "Test", { ambiguous: true }, 1, 1300, true).marker).toBeUndefined()
  expect(observe(panel, "Test", {}, 1, 1900, true).marker).toBeUndefined()
})

it("clears positions on a changed character, layout, slot, size, long gap or lost foreground", () => {
  for (const { read, name, at } of [
    { read: { ...other, slot: 1 } },
    { read: { ...other, grid: [first, second] } },
    { read: { ...other, size: [1600, 900] as [number, number] } },
    { read: { ...other, grid: [third, second, first] } },
    { read: other, name: "Other" },
    { read: other, at: 5000 },
    { read: other, at: 600 },
  ]) {
    const result = known().observe(read, name ?? "Test", another, 1, at ?? 1200, true)
    expect(result.marker).toBeUndefined()
    expect(result.checked).toBe(1)
  }
  const order = known()
  order.clear()
  expect(order.observe(other, "Test", another, 1, 1200, true).marker).toBeUndefined()
})

it("invalidates stale positions on scroll or a different piece in a known tile", () => {
  const order = known()
  order.observe(other, "Test", another, 1, 1200, true)
  const moved = order.observe({ ...panel, active: 2 }, "Test", goal, 1, 1800, true)
  expect(moved.checked).toBe(1)
  expect(moved.marker?.rects[0]).toBe(third)
  const sorted = order.observe({ ...other, active: 2 }, "Test", another, 1, 2400, true)
  expect(sorted.checked).toBe(1)
  expect(sorted.marker).toBeUndefined()
})

it("keeps the verified pass across the next passive read without storing a raw item identifier", () => {
  const { observe } = tileOrder()
  const index = panelIndex(
    [
      flower,
      { ...flower, substats: [...flower.substats.slice(0, 3), { key: "eleMas", value: 74 }] },
    ],
    [],
  )
  const start = observe(other, "Test", index.match(other), 0, 300, true)
  expect(start.marker).toBeUndefined()
  const found = observe(panel, "Test", index.match(panel), 0, 300, true)
  expect(found.confirmed).toBe(true)
  expect(found.checked).toBe(2)
  expect(observe(panel, "Test", index.match(panel), 0, 750).checked).toBe(2)
})

it("does not accept a moving border with the old text during a selection transition", () => {
  const order = known()
  const moving = { ...panel, active: 1 }
  expect(order.observe(moving, "Test", goal, 1, 1000).marker).toBeUndefined()
  expect(order.observe(other, "Test", another, 1, 1200).marker).toBeUndefined()
  expect(order.observe(other, "Test", another, 1, 1600).marker?.rects[0]).toBe(first)
})
