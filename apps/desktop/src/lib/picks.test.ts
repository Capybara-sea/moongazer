// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { fitsPicks, togglePick } from "./picks"

describe("a column filter's picks", () => {
  const options = ["a", "b", "c"] as const

  it("keep what any of them fits, and everything while there are none", () => {
    const kept = (picks: number[]) => [1, 2, 3].filter(n => fitsPicks(picks, p => p === n))
    expect(kept([])).toEqual([1, 2, 3])
    expect(kept([3, 1])).toEqual([1, 3])
  })

  it("are added and taken out by pressing an option, in the options' order", () => {
    expect(togglePick(options, [], "c")).toEqual(["c"])
    expect(togglePick(options, ["c"], "a")).toEqual(["a", "c"])
    expect(togglePick(options, ["a", "c"], "a")).toEqual(["c"])
    expect(togglePick(options, ["c"], "c")).toEqual([])
  })

  it("are none once every option is picked", () => {
    expect(togglePick(options, ["a", "c"], "b")).toEqual([])
  })
})
