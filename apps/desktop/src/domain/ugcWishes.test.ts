// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { summarizeUgc, type UgcRecord } from "./ugcWishes"

const record = (id: number, op: number, rank: number): UgcRecord => ({
  id: String(id),
  op,
  itemId: 260001,
  rank,
  time: id,
  name: "",
})

describe("summarizeUgc", () => {
  it("counts the event odes as one pool and the standard ode's four-stars as its top", () => {
    const [event, standard] = summarizeUgc([
      record(1, 20011, 3),
      record(2, 20021, 5),
      record(3, 1000, 3),
      record(4, 20012, 3),
      record(5, 1000, 4),
      record(6, 1000, 3),
    ])
    expect(event?.total).toBe(3)
    expect(event?.tops.map(pull => [pull.id, pull.pity])).toEqual([["2", 2]])
    expect(event?.pity).toBe(1)
    expect(standard?.top).toBe(4)
    expect(standard?.tops.map(pull => [pull.id, pull.pity])).toEqual([["5", 2]])
    expect(standard?.pity).toBe(1)
    expect(standard?.counts).toEqual({ 5: 0, 4: 1, 3: 2, 2: 0 })
  })
})
