// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { nextSort, sortRows } from "./sortRows"

type Row = { id: number; count?: number; name: string }
const rows: Row[] = [
  { id: 1, count: 2, name: "b" },
  { id: 2, name: "a" },
  { id: 3, count: 5, name: "c" },
  { id: 4, count: 2, name: "a" },
]
const values = { count: (r: Row) => r.count, name: (r: Row) => r.name }
const ids = (sorted: readonly Row[]) => sorted.map(r => r.id)

describe("sortRows", () => {
  it("keeps the rows' own order without a sort", () => {
    expect(sortRows(rows, null, values)).toBe(rows)
  })

  it("sorts either way, ties in their own order and rows without a value last", () => {
    expect(ids(sortRows(rows, { key: "count", desc: false }, values))).toEqual([1, 4, 3, 2])
    expect(ids(sortRows(rows, { key: "count", desc: true }, values))).toEqual([3, 1, 4, 2])
    expect(ids(sortRows(rows, { key: "name", desc: false }, values))).toEqual([2, 4, 1, 3])
  })
})

describe("nextSort", () => {
  it("goes the column's first way, then the other, then back to none", () => {
    const first = nextSort(null, "count", true)
    expect(first).toEqual({ key: "count", desc: true })
    const second = nextSort(first, "count", true)
    expect(second).toEqual({ key: "count", desc: false })
    expect(nextSort(second, "count", true)).toBeNull()
    expect(nextSort(second, "name", false)).toEqual({ key: "name", desc: false })
  })
})
