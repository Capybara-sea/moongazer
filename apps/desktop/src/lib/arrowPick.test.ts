// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { KeyboardEvent } from "react"
import { describe, expect, it } from "vitest"
import { arrowPick } from "./arrowPick"

/** Three items; returns what each key from the first one did. */
function press(key: string, from = 0) {
  const done: string[] = []
  const items = ["a", "b", "c"].map(name => ({
    focus: () => done.push(`focus ${name}`),
    click: () => done.push(`click ${name}`),
  }))
  const group = { querySelectorAll: () => items }
  let prevented = false
  const event = {
    key,
    currentTarget: Object.assign(items[from] as object, { closest: () => group }),
    preventDefault: () => {
      prevented = true
    },
  }
  arrowPick(event as unknown as KeyboardEvent<HTMLButtonElement>)
  return { done, prevented }
}

describe("arrowPick", () => {
  it("focuses and picks the next item, round the ends", () => {
    expect(press("ArrowRight").done).toEqual(["focus b", "click b"])
    expect(press("ArrowDown", 2).done).toEqual(["focus a", "click a"])
    expect(press("ArrowLeft").done).toEqual(["focus c", "click c"])
    expect(press("ArrowUp", 1).done).toEqual(["focus a", "click a"])
  })

  it("goes to either end with Home and End", () => {
    expect(press("Home", 2).done).toEqual(["focus a", "click a"])
    expect(press("End").done).toEqual(["focus c", "click c"])
  })

  it("leaves other keys alone", () => {
    expect(press("Tab")).toEqual({ done: [], prevented: false })
    expect(press("Enter")).toEqual({ done: [], prevented: false })
  })
})
