// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import { ARCANA, arcanaView, boxCode, listedArcana, roman, tierFills } from "./arcana"

const none = Array<number>(22).fill(0)
/** 14 kinds, 20 copies: made up. */
const held = [2, 1, 1, 3, 0, 1, 2, 1, 0, 1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 2]

function account(arcana?: Record<number, number>) {
  return parseAccount({ format: "GOOD", gi_endgame: { theater: { season: 1, arcana } } })
}

describe("the Box code", () => {
  // Checked against the exchange site's own encoder, format version 0.
  it("matches the site's encoder", () => {
    expect(boxCode(none)).toBe("32A95")
    expect(boxCode(held)).toBe("J7BG8AK4AALH4")
    expect(boxCode(Array(22).fill(1))).toBe("639ZZZZW6")
    expect(boxCode(Array(22).fill(9))).toBe("A56TM8ETM8ETM8ETM8ETF3")
    expect(boxCode(none.map((_, i) => i % 10))).toBe("A5236F4QH4A36F4QH4A3F2")
  })

  it("records more than nine copies as nine", () => {
    expect(boxCode(Array(22).fill(12))).toBe(boxCode(Array(22).fill(9)))
  })
})

describe("the cards held", () => {
  it("is not read without the list, and lists every card when none is held", () => {
    expect(arcanaView(account())).toBeUndefined()
    const view = arcanaView(account({}))
    expect(view?.rows.length).toBe(ARCANA.length)
    expect(view?.kinds).toBe(0)
  })

  it("counts kinds, copies and what the Box code caps", () => {
    const view = arcanaView(account({ 1: 2, 4: 12, 22: 1 }))
    expect(view).toMatchObject({ kinds: 3, copies: 15, capped: 1, boxCopies: 12 })
    if (!view) return
    expect(listedArcana(view, "held").map(row => row.info.id)).toEqual([1, 4, 22])
    expect(listedArcana(view, "duplicate").map(row => row.info.id)).toEqual([1, 4])
    expect(listedArcana(view, "missing").length).toBe(19)
  })

  it("fills each tier over its own range", () => {
    expect(tierFills(0)).toEqual([0, 0, 0])
    expect(tierFills(1)).toEqual([1, 0, 0])
    expect(tierFills(12)).toEqual([1, 1, 0])
    expect(tierFills(17)).toEqual([1, 1, 0.5])
    expect(tierFills(22)).toEqual([1, 1, 1])
  })

  it("numbers the cards in Roman numerals", () => {
    expect([1, 4, 9, 14, 19, 20, 22].map(roman)).toEqual([
      "I",
      "IV",
      "IX",
      "XIV",
      "XIX",
      "XX",
      "XXII",
    ])
  })
})
