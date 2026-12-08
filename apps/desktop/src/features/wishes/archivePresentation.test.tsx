// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { pullsByPool, summarize, type WishRecord } from "@/domain/wishes"
import { characterArrivals } from "@/domain/wishOdds"
import { en } from "@/i18n/en"
import { zh } from "@/i18n/zh"
import { ArchiveInventory } from "./ArchiveInventory"
import {
  ARCHIVE_LAYOUTS,
  archiveInventory,
  presentPool,
  presentRadiance,
  readLayout,
} from "./archivePresentation"
import { WishSequence } from "./WishSequence"

const record = (n: number, rank: number, itemId: number, gachaType = 301): WishRecord => ({
  id: String(9007199254740993n + BigInt(n)),
  time: Date.UTC(2026, 0, 1),
  gachaType,
  rank,
  itemId,
  name: "",
})

describe("the desktop wish archive", () => {
  it("presents the local 301/400 segments and decimal IDs in their existing order, without counting unknowns as 3★", () => {
    const rows = [
      record(0, 3, 11301),
      record(1, 0, 0, 400),
      record(2, 5, 10000002, 400),
      record(3, 4, 11401),
    ]
    const pulls = pullsByPool(rows).character
    const presented = presentPool(pulls)
    expect(presented).toMatchObject({ threes: 1, unknown: 1, scale: 3, min: 3, max: 3 })
    expect(presented.fragments.map(f => [f.start, f.end, f.terminal?.id])).toEqual([
      [3, 4, undefined],
      [0, 3, rows[2]?.id],
    ])
    expect(presented.fragments[1]?.terminal).toBe(pulls[2])
    expect(presentPool(pulls.slice(0, 3)).fragments[0]).toEqual({ start: 3, end: 3 })
    expect(presentPool([]).fragments).toEqual([])
    const output = renderToStaticMarkup(<WishSequence pulls={pulls} data={presented} />)
    expect(output).toContain(zh.wishes.archive.sequence)
    expect(output).toContain(zh.wishes.archive.inProgress)
    expect(output).toContain(zh.wishes.archive.archiveEdge)
  })
  it("adds a bar chart without changing either existing layout or the default", () => {
    expect(ARCHIVE_LAYOUTS).toEqual(["sequence", "grid", "bars"])
    expect(readLayout("unconfigured")).toBe("sequence")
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
        // At the native hard pity the next pull is a five-star, so its CDF is the conditional UP rate.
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
  it("groups actual wishes with desktop metadata, not inventory ownership, keeping account inputs separate", () => {
    const rows = [
      record(1, 5, 10000002),
      record(2, 3, 11301),
      record(3, 5, 10000002, 400),
      record(4, 0, 0),
    ]
    expect(archiveInventory(rows, "characters").map(i => [i.record.itemId, i.count])).toEqual([
      [10000002, 2],
    ])
    expect(archiveInventory(rows, "weapons").map(i => [i.record.itemId, i.count])).toEqual([
      [11301, 1],
    ])
    expect(archiveInventory([], "characters")).toEqual([])
    expect(renderToStaticMarkup(<ArchiveInventory records={rows} kind="characters" />)).toContain(
      "×2",
    )
  })
  it("translates the short conditional-odds label and single caution in both desktop languages", () => {
    expect(zh.wishes.archive.nextFive).toBe("\u4e0b\u4e2a\u4e94\u661f UP \u7387")
    expect(zh.wishes.archive.estimateNote).toBe(
      "\u6839\u636e\u5f53\u524d\u5df2\u6709\u6570\u636e\u8ba1\u7b97\uff0c\u53ef\u80fd\u5b58\u5728\u8bef\u5dee",
    )
    expect(en.wishes.archive.nextFive).toBe("Next 5★ UP")
    expect(Object.keys(en.wishes.archive).sort()).toEqual(Object.keys(zh.wishes.archive).sort())
  })
})
