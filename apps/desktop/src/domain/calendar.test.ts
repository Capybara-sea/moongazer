// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { versionSpan } from "./calendar"

/** A moment given in China time (UTC+8). */
const cst = (month: number, day: number, hour: number, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour - 8, minute)

describe("the version", () => {
  it("runs 42 days from one update's 06:00 to the next", () => {
    expect(versionSpan(cst(11, 24, 12))).toEqual({ start: cst(11, 4, 6), end: cst(12, 16, 6) })
    expect(versionSpan(cst(11, 4, 6))).toEqual({ start: cst(11, 4, 6), end: cst(12, 16, 6) })
    expect(versionSpan(cst(11, 4, 5, 59)).end).toBe(cst(11, 4, 6))
    expect(versionSpan(cst(12, 16, 6)).start).toBe(cst(12, 16, 6))
  })
})
