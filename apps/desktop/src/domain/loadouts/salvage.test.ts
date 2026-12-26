// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { PanelRead } from "@/lib/backend/enhancement"
import { flower } from "./fixtures/artifacts"
import { panelIndex } from "./panel"
import { salvageReader } from "./salvage"

const data = panelIndex([flower], [])
const page: PanelRead = {
  view: "salvage",
  size: [2560, 1440],
  list: false,
  grid: [],
  active: null,
  character: null,
  set: 0,
  slot: 0,
  main: 0,
  stats: [0, 1, 2, 3],
}

it("keeps the salvage groups stable through missing titles and rolls without reusing a verdict", () => {
  const read = salvageReader()
  const complete = data.match(page)
  expect(read(page, data.sets, complete, 0)?.index).toBeUndefined()
  expect(read(page, data.sets, complete, 100)?.index).toBe(0)
  for (let n = 200; n < 10000; n += 400) {
    const gap: PanelRead = { ...page, view: "artifact", stats: [] }
    const partial = { ...page, set: null, stats: [0, 1, 2] }
    for (const [i, frame] of [gap, partial, page, page].entries()) {
      const result = read(frame, data.sets, data.match(frame), n + i * 100)
      expect(result?.slot).toBe("flower")
      expect(result?.setKey).toBe(flower.setKey)
      expect(result?.index).toBe(i === 3 ? 0 : undefined)
    }
  }
})

it("keeps only independently read labels when the set or slot changes", () => {
  const read = salvageReader()
  const sets = ["A", "B"]
  expect(read(page, sets, {}, 0)?.setKey).toBe("A")
  const changed = read({ ...page, set: 1, slot: null }, sets, {}, 200)
  expect(changed?.setKey).toBe("B")
  expect(changed?.slot).toBeUndefined()
  const slot = read({ ...page, slot: 1, set: 1 }, sets, {}, 400)
  expect(slot?.slot).toBe("plume")
  expect(read({ ...page, slot: 2, set: null }, sets, {}, 600)?.setKey).toBeUndefined()
  expect(read({ ...page, slot: null, set: null }, sets, {}, 3000)?.slot).toBeUndefined()
})

it("clears verdicts on a new inventory, duplicate matches, focus loss and page exits", () => {
  const read = salvageReader()
  const hit = data.match(page)
  const sets = [...data.sets]
  read(page, data.sets, hit, 0)
  expect(read(page, sets, hit, 100)?.index).toBeUndefined()
  expect(read(page, sets, hit, 200)?.index).toBe(0)
  expect(read(page, sets, { ambiguous: true }, 300)?.index).toBeUndefined()
  expect(read(null, sets, {}, 500, true)?.setKey).toBe(flower.setKey)
  expect(read({ ...page, view: "unknown" }, sets, {}, 2600)).toBeUndefined()
  for (const frame of [
    null,
    { ...page, view: "artifact" as const, list: true },
    { ...page, view: "character" as const },
    { ...page, view: "enhancement" as const },
    { ...page, view: "inventory" as const },
  ]) {
    expect(read(page, sets, hit, 3000)?.index).toBeUndefined()
    expect(read(page, sets, hit, 3100)?.index).toBe(0)
    expect(read(frame, sets, {}, 3200)).toBeUndefined()
  }
})
