// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { ListPreview, PanelRead, TileRect } from "@/lib/backend/enhancement"
import { enhancementCharacter, previewRect, scanReport } from "./scanReport"

const rect: TileRect = [0.05, 0.2, 0.075, 0.14]
const preview: ListPreview = {
  bounds: [0, 0.1, 0.44, 0.8],
  width: 440,
  height: 400,
  pixels: new Uint8ClampedArray(440 * 400 * 4),
}
const panel: PanelRead = {
  view: "artifact",
  size: [2000, 1000],
  list: true,
  character: null,
  slot: 0,
  set: 0,
  main: 0,
  stats: [0, 1, 2],
  active: 0,
  grid: [rect],
  preview,
}
const input: Parameters<typeof scanReport>[0] = {
  at: 1000,
  live: false,
  pinned: "",
  focus: { character: "Test", slot: "flower", index: 0, carried: true },
  selectionRead: true,
  previewScore: false,
  checked: 1,
  position: 0,
  ambiguous: false,
  confirmed: true,
  panel,
  candidates: { total: 22, offSet: 10, alternate: 2, improving: 7 },
}

it("maps game coordinates into the cropped, downscaled list", () => {
  const [x, y, width, height] = previewRect(rect, preview)
  expect(x).toBeCloseTo(50)
  expect(y).toBeCloseTo(50)
  expect(width).toBeCloseTo(75)
  expect(height).toBeCloseTo(70)
  expect(previewRect(preview.bounds, preview)).toEqual([0, 0, preview.width, preview.height])
})

it("scopes an enhancement to a recent live reading of the same slot only", () => {
  const report = scanReport({ ...input, live: true })
  expect(enhancementCharacter(report, "flower", 1300)).toBe("Test")
  expect(enhancementCharacter(report, "plume", 1300)).toBeUndefined()
  expect(enhancementCharacter(report, "flower", 5000)).toBeUndefined()
  expect(enhancementCharacter(undefined, "flower", 1300)).toBeUndefined()
  for (const change of [{ live: false }, { mismatch: true }, { view: "inventory" as const }])
    expect(enhancementCharacter({ ...report, ...change }, "flower", 1300)).toBeUndefined()
})

it("retains counts and states without copying the image, vocabulary indices or inventory index", () => {
  const report = scanReport({ ...input, marker: { rects: [rect], expires: 2100 } })
  expect(report.source).toBe("carried")
  expect(report.readSet && report.readMain).toBe(true)
  expect(report.statCount).toBe(3)
  expect(report.candidates?.total).toBe(22)
  expect(report.candidates?.improving).toBe(7)
  expect(report.checked).toBe(1)
  expect(report.tiles).toBe(1)
  expect(report.selection).toBe(1)
  expect(report.position).toBe(1)
  expect(report.outlines).toBe(1)
  expect(report.confirmed).toBe(true)
  for (const key of ["panel", "preview", "pixels", "stats", "set", "level", "index", "active"]) {
    expect(Object.hasOwn(report, key)).toBe(false)
  }
})

it("recognizes a selection without requiring a visible border or an upgrade recommendation", () => {
  const report = scanReport({
    ...input,
    panel: { ...panel, active: null },
    checked: 0,
    position: undefined,
    confirmed: false,
  })
  expect(report.selectionRead).toBe(true)
  expect(report.selection).toBeUndefined()
  expect(report.checked).toBe(0)
  expect(report.confirmed).toBe(false)
  expect(report.outlines).toBe(0)
  expect(scanReport({ ...input, selectionRead: false }).selectionRead).toBe(false)
})

it("separates pinned scope from an observed mismatch and requires a verified outline", () => {
  const report = scanReport({ ...input, pinned: "Other" })
  expect(report.source).toBe("pinned")
  expect(report.character).toBe("Other")
  expect(report.mismatch).toBe(false)
  expect(scanReport({ ...input, pinned: "Other", focus: { character: "Test" } }).mismatch).toBe(
    true,
  )
  expect(report.confirmed).toBe(false)
  expect(scanReport({ ...input, focus: {} }).source).toBe("unknown")
  expect(scanReport({ ...input, focus: { character: "Test" } }).source).toBe("detected")
})
