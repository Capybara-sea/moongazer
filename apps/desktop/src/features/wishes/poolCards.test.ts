// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { summarizeUgc, type UgcRecord } from "@/domain/ugcWishes"
import { ugcCard } from "./poolCards"

const record = (id: number, rank: number): UgcRecord => ({
  id: String(id),
  op: 20011,
  itemId: 260001,
  rank,
  time: id,
  name: "",
})

describe("ugcCard", () => {
  it("puts each four-star under the five-star its run ended in, and the rest in the current run", () => {
    const [event] = summarizeUgc([
      record(1, 4),
      record(2, 3),
      record(3, 5),
      record(4, 3),
      record(5, 4),
      record(6, 4),
      record(7, 5),
      record(8, 4),
    ])
    if (!event) throw new Error("no event odes")
    const card = ugcCard(event)
    expect(
      card.rows.map(row => [row.id, row.ticks.map(tick => [tick.id, tick.at, tick.gap])]),
    ).toEqual([
      [
        "7",
        [
          ["5", 2, 2],
          ["6", 3, 1],
        ],
      ],
      ["3", [["1", 1, 1]]],
    ])
    expect(card.current.map(tick => tick.id)).toEqual(["8"])
    expect(card.counts.map(c => c.rank)).toEqual([5, 4, 3, 2])
    expect(card.second).toEqual({ rank: 4, pity: 0, of: 10 })
  })
})
