// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  direction,
  placesOf,
  planRoll,
  RollingNumber,
  type Seen,
  shouldRoll,
} from "./RollingNumber"

const on = { hidden: false, motion: true, shownFor: 1000 }
const seen = (text: string, value?: number, reset = "a"): Seen => ({ text, value, reset })

describe("shouldRoll", () => {
  it("rolls a number that changed while shown", () => {
    expect(shouldRoll(seen("9"), seen("10"), on)).toBe(true)
    expect(shouldRoll(seen("12 left", 12), seen("11 left", 11), on)).toBe(true)
  })

  it("does not roll the first time, nor when its page is shown again", () => {
    // Both start without a number seen: the page's <Activity> forgets it when hidden.
    expect(shouldRoll(undefined, seen("10"), on)).toBe(false)
    // The changes held back while hidden come just after.
    expect(shouldRoll(seen("9"), seen("10"), { ...on, shownFor: 100 })).toBe(false)
  })

  it("does not roll for another account or snapshot", () => {
    expect(shouldRoll(seen("9", 9, "a"), seen("10", 10, "b"), on)).toBe(false)
  })

  it("does not roll while the window is hidden or with motion off", () => {
    expect(shouldRoll(seen("9"), seen("10"), { ...on, hidden: true })).toBe(false)
    expect(shouldRoll(seen("9"), seen("10"), { ...on, motion: false })).toBe(false)
  })

  it("does not roll the same number written another way, or text without digits", () => {
    expect(shouldRoll(seen("1,200", 1200), seen("1.2K", 1200), on)).toBe(false)
    expect(shouldRoll(seen("—"), seen("12"), on)).toBe(false)
    expect(shouldRoll(seen("9"), seen("9"), on)).toBe(false)
  })

  it("shows at once when a point, unit or word comes, goes or moves", () => {
    expect(shouldRoll(seen("99.9%", 0.999), seen("100%", 1), on)).toBe(false)
    expect(shouldRoll(seen("11.9M"), seen("12M"), on)).toBe(false)
    expect(shouldRoll(seen("99.5\u4e07"), seen("101\u4e07"), on)).toBe(false)
    expect(shouldRoll(seen("1.25K"), seen("12.5K"), on)).toBe(false)
    expect(shouldRoll(seen("\u77ed\u7f3a 3", 3), seen("3", 3), on)).toBe(false)
    // Thousands separators are not part of the shape.
    expect(shouldRoll(seen("999"), seen("1,000"), on)).toBe(true)
    expect(shouldRoll(seen("99.8%", 0.998), seen("99.9%", 0.999), on)).toBe(true)
  })
})

describe("direction", () => {
  it("goes by the value when given, else by the digits", () => {
    expect(direction(seen("980K", 980_000), seen("1.2M", 1_200_000))).toBe(1)
    expect(direction(seen("12"), seen("9"))).toBe(-1)
    expect(direction(seen("99.9%", 0.999), seen("100%", 1))).toBe(1)
  })
})

describe("placesOf", () => {
  it("keeps each run of other characters, spaces and all, in one place", () => {
    expect(placesOf("2 / 3 left").map(p => p.char)).toEqual([" left", "3", " / ", "2"])
    expect(placesOf("\u5269\u4f59 12").map(p => p.char)).toEqual(["2", "1", "\u5269\u4f59 "])
  })
})

describe("planRoll", () => {
  it("rolls a digit up when the number grows and down when it shrinks, the short way", () => {
    const [up] = planRoll(placesOf("9"), "0", 1)
    expect(up).toMatchObject({ from: 19, to: 20, fresh: false })
    const [down] = planRoll(placesOf("0"), "9", -1)
    expect(down).toMatchObject({ from: 30, to: 29, fresh: false })
    expect(planRoll(placesOf("3"), "3", 1)[0]).toMatchObject({ from: 23, to: 23 })
  })

  it("widens new places in and narrows gone ones out, separators with them", () => {
    const grown = planRoll(placesOf("999"), "1,000", 1)
    expect(grown.map(s => s.char).join("")).toBe("000,1")
    expect(grown.slice(0, 3).every(s => !s.outFrom && !s.outTo)).toBe(true)
    expect(grown[3]).toMatchObject({ char: ",", outFrom: true, outTo: false })
    expect(grown[4]).toMatchObject({ char: "1", outFrom: true, outTo: false, from: 21, to: 21 })
    const shrunk = planRoll(placesOf("1,000"), "999", -1)
    expect(shrunk).toHaveLength(5)
    expect(shrunk[3]).toMatchObject({ char: ",", outFrom: false, outTo: true })
    expect(shrunk[4]).toMatchObject({ char: "1", outFrom: false, outTo: true })
  })

  it("leaves suffixes and points in place and changes them at once", () => {
    const slots = planRoll(placesOf("1.2K"), "1.3K", 1)
    expect(slots[0]).toMatchObject({ char: "K", digit: false, fresh: true })
    expect(slots[1]).toMatchObject({ char: "3", from: 22, to: 23 })
    expect(slots[2]).toMatchObject({ char: ".", digit: false })
  })

  it("goes on from where a roll is going and stays in the middle copy, however many changes", () => {
    let places = placesOf("1")
    for (const next of ["0", "9", "8", "7", "6"]) {
      const [slot] = planRoll(places, next, 1)
      expect(slot).toMatchObject({ to: 20 + Number(next), fresh: false })
      expect(slot?.from).toBeGreaterThanOrEqual(0)
      places = [{ char: next, digit: true, p: slot?.to ?? 0, out: false }]
    }
    expect(planRoll(places, "5", -1)[0]).toMatchObject({ from: 26, to: 25 })
  })
})

describe("RollingNumber", () => {
  it("is plain text the first time", () => {
    expect(renderToStaticMarkup(<RollingNumber value={3280} />)).toBe("3,280")
    expect(renderToStaticMarkup(<RollingNumber text="12 left" value={12} />)).toBe("12 left")
  })
})
