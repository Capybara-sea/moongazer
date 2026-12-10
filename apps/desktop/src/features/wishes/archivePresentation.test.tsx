// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { pullsByPool, summarize, type WishRecord } from "@/domain/wishes"
import { characterArrivals } from "@/domain/wishOdds"
import { en } from "@/i18n/en"
import { zh } from "@/i18n/zh"
import { ongoingInterval, presentPool, presentRadiance } from "./archivePresentation"
import { poolCard } from "./poolCards"
import { WishSequence } from "./WishSequence"

const record = (n: number, rank: number, itemId: number, gachaType = 301): WishRecord => ({
  id: String(9007199254740993n + BigInt(n)),
  time: Date.UTC(2026, 0, 1),
  gachaType,
  rank,
  itemId,
  name: "",
})

describe("the pool cards' presentation", () => {
  it("cuts a pool into runs ending in the top rank, the current run first", () => {
    const rows = [
      record(0, 3, 11301),
      record(1, 0, 0, 400),
      record(2, 5, 10000002, 400),
      record(3, 4, 11401),
    ]
    const pulls = pullsByPool(rows).character
    const presented = presentPool(pulls)
    expect(presented.scale).toBe(3)
    expect(presented.fragments.map(f => [f.start, f.end, f.terminal?.id])).toEqual([
      [3, 4, undefined],
      [0, 3, rows[2]?.id],
    ])
    expect(presentPool(pulls.slice(0, 3)).fragments[0]).toEqual({ start: 3, end: 3 })
    expect(presentPool([]).fragments).toEqual([])
    expect(presentPool(pulls, 4).fragments.map(f => [f.start, f.end])).toEqual([
      [4, 4],
      [3, 4],
      [0, 3],
    ])
    expect(ongoingInterval(pulls, 4)).toBe(0)
    expect(ongoingInterval(pulls, 5)).toBe(1)
    const card = poolCard(summarize("character", pulls), pulls)
    const output = renderToStaticMarkup(
      <WishSequence
        pulls={card.pulls}
        data={presentPool(card.pulls)}
        top={5}
        of={90}
        label="list"
        currentLabel="[current]"
      />,
    )
    expect(output).toContain(zh.wishes.archive.sequence)
    expect(output).toContain("[current]")
    expect(output).toContain(zh.wishes.archive.archiveEdge)
  })

  it("displays the same guarantee, counter and conditional chance as the local wish model", () => {
    const empty = summarize("character", [])
    expect(presentRadiance(empty)).toEqual({
      counter: undefined,
      guaranteed: undefined,
      chance: undefined,
    })
    for (const count of [0, 1, 2, 3]) {
      for (const guaranteed of [false, true]) {
        // At the hard pity the next pull is a five-star, so its CDF is the conditional UP rate.
        const forecast = characterArrivals({ pity: 89, guaranteed, radiance: count }, 1)
        const badge = presentRadiance({ ...empty, total: 1, radiance: count, guaranteed })
        expect(badge.chance).toBeCloseTo(forecast.cdf[0]?.[1] ?? Number.NaN, 12)
        expect(badge).toEqual({
          counter: count,
          guaranteed,
          chance: guaranteed || count === 3 ? 1 : 0.5,
        })
      }
    }
  })

  it("has the same text in both languages", () => {
    expect(Object.keys(en.wishes.archive).sort()).toEqual(Object.keys(zh.wishes.archive).sort())
    expect(Object.keys(en.wishes.deleteArchive).sort()).toEqual(
      Object.keys(zh.wishes.deleteArchive).sort(),
    )
  })
})
