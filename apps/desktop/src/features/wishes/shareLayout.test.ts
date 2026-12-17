// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { type ListSize, layoutShare } from "./shareLayout"

const bare = { owner: false, logo: false }
const rows = (count: number, height = 71): ListSize => ({
  heights: Array<number>(count).fill(height),
  grid: false,
  head: 22,
  foot: 0,
})
const cells = (count: number): ListSize => ({ ...rows(count, 112), grid: true, head: 0 })

describe("the share image's layout", () => {
  it("puts the cards in one row, all as tall as the longest", () => {
    const { cards, width, height } = layoutShare([rows(3), cells(30), rows(12)], bare)
    expect(new Set(cards.map(card => card.y)).size).toBe(1)
    expect(new Set(cards.map(card => card.height)).size).toBe(1)
    for (const [i, card] of cards.entries()) {
      const next = cards[i + 1]
      expect(card.x + card.width).toBeLessThan(next ? next.x : width)
      for (const item of card.items) expect(item.y).toBeLessThan(card.y + card.height)
    }
    const longest = layoutShare([rows(12)], bare)
    expect(height).toBe(longest.height)
  })

  it("makes room for the owner and the logo only when they show", () => {
    const at = (owner: boolean, logo: boolean) => layoutShare([rows(3)], { owner, logo })
    const none = at(false, false)
    expect([none.ownerY, none.logoY]).toEqual([undefined, undefined])
    expect(none.cards[0]?.y).toBe(none.cards[0]?.x)
    expect(none.height).toBe((none.cards[0]?.height ?? 0) + 2 * (none.cards[0]?.y ?? 0))
    expect(at(false, true).height).toBeGreaterThan(none.height)
    expect(at(false, true).cards).toEqual(none.cards)
    expect(at(true, false).cards[0]?.y).toBeGreaterThan(none.cards[0]?.y ?? 0)
  })

  it("lays a grid six in a row", () => {
    const card = layoutShare([cells(13)], bare).cards[0]
    expect(new Set(card?.items.map(item => item.x)).size).toBe(6)
    expect(new Set(card?.items.map(item => item.y)).size).toBe(3)
  })

  it("goes on in another column when a list is long, about evenly", () => {
    const card = layoutShare([rows(61)], bare).cards[0]
    const columns = card?.columns.map(
      column => card.items.filter(item => item.x === column.x).length,
    )
    expect(columns).toEqual([31, 30])
  })

  it("keeps within what can be drawn, at twice the size for seven pools of 60", () => {
    for (const list of [rows(61), rows(61, 40), cells(60)]) {
      expect(layoutShare(Array<ListSize>(7).fill(list), { owner: true, logo: true }).scale).toBe(2)
    }
    for (const list of [rows(3000), cells(3000)]) {
      const { width, height, scale } = layoutShare(Array<ListSize>(7).fill(list), bare)
      expect(Math.max(width, height) * scale).toBeLessThanOrEqual(16384)
    }
  })

  it("takes a pool without a pull of its top rank", () => {
    const card = layoutShare([{ ...cells(0), foot: 1 }], bare).cards[0]
    expect(card?.items).toEqual([])
    expect(card?.foot.y).toBeLessThan((card?.y ?? 0) + (card?.height ?? 0))
  })
})
