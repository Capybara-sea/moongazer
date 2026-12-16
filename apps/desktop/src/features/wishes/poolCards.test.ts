// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { summarizeUgc, type UgcRecord } from "@/domain/ugcWishes"
import { pullsByPool, summarize, summarizeAll, type WishRecord } from "@/domain/wishes"
import { zh } from "@/i18n/zh"
import { emptyPoolNames, poolCard, ugcCard, ugcCards } from "./poolCards"

const ode = (id: number, rank: number, op = 20011): UgcRecord => ({
  id: String(id),
  op,
  itemId: 260001,
  rank,
  time: id,
  name: "",
})

const wish = (n: number, rank: number, gachaType: number): WishRecord => ({
  id: String(9007199254740993n + BigInt(n)),
  time: Date.UTC(2026, 0, 1),
  gachaType,
  rank,
  itemId: 0,
  name: `[Drop ${n}]`,
})

describe("pool cards", () => {
  it("keeps every ode, and its top two ranks newest first with their own wishes", () => {
    const records = [1, 2, 3, 4, 5, 6, 7, 8].map((id, i) =>
      ode(id, [4, 3, 5, 3, 4, 4, 5, 4][i] ?? 3),
    )
    const [event] = summarizeUgc(records)
    if (!event) throw new Error("no event odes")
    const card = ugcCard(event, records)
    expect(card.pulls.map(p => p.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"])
    expect(card.tops.map(p => [p.id, p.pity])).toEqual([
      ["7", 4],
      ["3", 3],
    ])
    expect(card.seconds.map(p => [p.id, p.pity])).toEqual([
      ["8", 1],
      ["6", 1],
      ["5", 2],
      ["1", 1],
    ])
    expect(card.counts.map(c => c.rank)).toEqual([5, 4, 3, 2])
    expect(card.second).toEqual({ rank: 4, pity: 0, of: 10 })
  })

  it("shows the guarantee only while it holds, and the Radiance on the character banner", () => {
    const pulls = pullsByPool([wish(0, 3, 301), wish(1, 3, 302)])
    const character = poolCard(summarize("character", pulls.character), pulls.character)
    expect(character.radiance).toEqual({ counter: 1, guaranteed: false, chance: 0.5 })
    expect(character.chips).toEqual([])
    const weapon = poolCard(summarize("weapon", pulls.weapon), pulls.weapon)
    expect(weapon.chips).toEqual([])
    const both = { ...summarize("character", pulls.character), guaranteed: true }
    expect(poolCard(both, pulls.character).chips.map(c => c.label)).toEqual([
      zh.wishes.row.guaranteed,
    ])
  })
})

describe("pools without records", () => {
  const { pools, ugcPools } = zh.wishes
  const standard = [ode(1, 3, 1000), ode(2, 4, 1000)]
  const both = [...standard, ode(3, 3, 20012)]
  const keys = (records: UgcRecord[], hideEmpty: boolean) =>
    ugcCards(records, hideEmpty).map(card => [card.key, card.total])

  it("leaves out the ode without records only while such pools are hidden", () => {
    expect(keys(standard, true)).toEqual([["ugc-standard", 2]])
    expect(keys([ode(1, 3)], true)).toEqual([["ugc-event", 1]])
    expect(keys(standard, false)).toEqual([
      ["ugc-event", 0],
      ["ugc-standard", 2],
    ])
  })

  it("shows both odes when both have records, and neither without any", () => {
    for (const hideEmpty of [true, false]) {
      expect(keys(both, hideEmpty)).toEqual([
        ["ugc-event", 1],
        ["ugc-standard", 2],
      ])
      expect(keys([], hideEmpty)).toEqual([])
    }
  })

  it("names the odes without records after the Genshin Impact pools, for an account with either", () => {
    const summaries = summarizeAll([wish(0, 3, 301), wish(1, 3, 302), wish(2, 3, 200)])
    const genshin = [pools.chronicled, pools.novice]
    expect(emptyPoolNames(summaries, standard)).toEqual([...genshin, ugcPools.event])
    expect(emptyPoolNames(summaries, [ode(1, 3)])).toEqual([...genshin, ugcPools.standard])
    expect(emptyPoolNames(summaries, both)).toEqual(genshin)
    expect(emptyPoolNames(summaries, [])).toEqual(genshin)
  })
})
