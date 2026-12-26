// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeAll, describe, expect, it, vi } from "vitest"
import type { UgcRecord } from "@/domain/ugcWishes"
import type { Tag, WishRecord } from "@/domain/wishes"
import { zh } from "@/i18n/zh"
import type { CardView } from "@/stores/poolCardStore"
import { type PoolCardModel, recordedCards } from "./poolCards"
import { drawCard } from "./shareCard"
import { type ListSize, layoutShare } from "./shareLayout"
import { listSize, RECENT, shareList } from "./shareList"
import type { SharePen } from "./sharePen"
import { drawPulls } from "./shareRows"

const t = zh.wishes

/** `fives` five-stars, each the last of ten wishes, then three more. */
const records = (gachaType: number, fives: number): WishRecord[] =>
  Array.from({ length: fives * 10 + 3 }, (_, i) => ({
    id: String(9007199254740993n + BigInt(gachaType * 100_000 + i)),
    time: Date.UTC(2000, 0, 1) + i * 1000,
    gachaType,
    rank: i % 10 === 9 ? 5 : 3,
    itemId: 0,
    name: `[Drop ${i}]`,
  }))
const ode = (id: number): UgcRecord => ({
  id: String(id),
  op: 1000,
  itemId: 260001,
  rank: 3,
  time: id,
  name: "[Ode]",
})

function only(card: PoolCardModel | undefined) {
  if (!card) throw new Error("no card")
  return card
}

describe("the pools offered", () => {
  it("are those with records, the novice wish and the odes too", () => {
    const keys = (wishes: WishRecord[], odes: UgcRecord[]) =>
      recordedCards(wishes, odes).map(card => card.key)
    expect(keys([...records(200, 1), ...records(100, 1), ...records(301, 1)], [ode(1)])).toEqual([
      "character",
      "standard",
      "novice",
      "ugc-standard",
    ])
    expect(keys([], [])).toEqual([])
  })
})

describe("what a card lists", () => {
  const card = only(recordedCards(records(200, 20), [])[0])
  const counts = (view: CardView, recent: boolean) =>
    shareList(card, view, recent, false).items.map(item => item.count)

  it("is every five-star newest first, under the current run except in the grid", () => {
    const tens = Array<number>(20).fill(10)
    expect(counts("grid", false)).toEqual(tens)
    expect(counts("list", false)).toEqual([3, ...tens])
    expect(counts("bar", false)).toEqual([3, ...tens])
  })

  it("is the newest few only, and says so", () => {
    expect(counts("grid", true)).toHaveLength(RECENT)
    expect(counts("list", true)).toHaveLength(RECENT + 1)
    expect(shareList(card, "grid", true, false).notes).toEqual([t.share.recentOf(RECENT, 20)])
    expect(shareList(card, "grid", false, false).notes).toEqual([])
  })

  it("explains the interval that starts with the records only while it shows", () => {
    expect(shareList(card, "bar", false, false).notes).toEqual([t.archive.intervalEdge])
    expect(shareList(card, "bar", true, false).notes).toEqual([t.share.recentOf(RECENT, 20)])
  })

  it("leaves out the oldest of a list too long, keeping the picture at twice the size", () => {
    const long = only(recordedCards(records(200, 400), [])[0])
    for (const view of ["list", "bar"] as const) {
      const list = shareList(long, view, false, false)
      const shown = list.items.filter(item => item.pull).length
      expect(shown).toBeGreaterThan(RECENT)
      expect(shown).toBeLessThan(400)
      expect(list.items[0]?.pull).toBeUndefined()
      expect(list.notes).toContain(t.share.tooLong(shown, 400))
      const lists = Array<ListSize>(7).fill(listSize(list))
      expect(layoutShare(lists, { owner: true, logo: true }).scale).toBe(2)
    }
    expect(shareList(long, "list", true, false).notes).toEqual([t.share.recentOf(RECENT, 400)])
  })

  it("says when there is no five-star", () => {
    const none = only(recordedCards(records(200, 0), [])[0])
    const { items, notes } = shareList(none, "grid", false, false)
    expect([items, notes]).toEqual([[], [t.card.none(t.card.rank(5))]])
  })
})

describe("the marks drawn", () => {
  beforeAll(() => {
    vi.stubGlobal("Path2D", class {})
    return () => vi.unstubAllGlobals()
  })

  /** Every text a card draws, on a pen that draws nothing. */
  function wordsOf(card: PoolCardModel, view: CardView) {
    const words: string[] = []
    const skip = () => {}
    const pen = {
      ctx: { save: skip, restore: skip, translate: skip, scale: skip, fill: skip, drawImage: skip },
      color: (css: string) => css,
      textOf: (name: string) => name,
      fillOf: (name: string) => name,
      measure: (value: string) => value.length * 10,
      box: skip,
      border: skip,
      stroke: skip,
      clip: (...args: unknown[]) => {
        const draw = args.at(-1)
        if (typeof draw === "function") draw()
      },
      words: (value: string) => {
        words.push(value)
      },
      close: skip,
    } as unknown as SharePen
    const list = shareList(card, view, false, false)
    const at = layoutShare([listSize(list)], { owner: false, logo: false }).cards[0]
    if (!at) throw new Error("no place")
    drawCard(pen, card, at)
    drawPulls(pen, card, list, at, new Map())
    return words
  }

  it("are UP and Radiance alone, in every view", () => {
    const base = only(recordedCards(records(301, 4), [])[0])
    const tags: Tag[] = ["won", "guaranteed", "lost", "radiance"]
    let next = 0
    const pulls = base.pulls.map(pull => (pull.rank === 5 ? { ...pull, tag: tags[next++] } : pull))
    const card: PoolCardModel = {
      ...base,
      pulls,
      chips: [{ label: t.row.guaranteed, tip: "", tone: "accent" }],
    }
    const { up, radianceShort, won, guaranteed, lost } = t.tags
    for (const view of ["grid", "list", "bar"] as const) {
      const words = wordsOf(card, view)
      expect(words.filter(word => word === up)).toHaveLength(2)
      expect(words.filter(word => word === radianceShort)).toHaveLength(1)
      expect(words.filter(word => [won, guaranteed, lost].includes(word))).toEqual([])
    }
  })
})
