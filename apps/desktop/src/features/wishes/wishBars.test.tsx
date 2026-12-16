// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { pullsByPool, summarize, type Tag, type WishRecord } from "@/domain/wishes"
import { zh } from "@/i18n/zh"
import { ongoingInterval, PAGE_SIZE } from "./archivePresentation"
import { PullBadge } from "./PullTag"
import { poolCard } from "./poolCards"
import { WishBars } from "./WishBars"

const a = zh.wishes.archive
const record = (n: number, rank: number, gachaType = n % 2 ? 400 : 301): WishRecord => ({
  id: String(9007199254740993n + BigInt(n)),
  time: Date.UTC(2000, 0, n + 1),
  rank,
  itemId: 910000 + n,
  name: `[Drop ${n}]`,
  gachaType,
})

describe("per-pool interval charts", () => {
  it("uses exact-rank arrivals across both character banners and retains an observed four-star interval above ten", () => {
    const ranks = [4, ...Array<number>(9).fill(3), 5, 4, 3, 5]
    const pulls = pullsByPool(ranks.map((rank, i) => record(i, rank))).character
    const pool = summarize("character", pulls)
    const card = poolCard(pool, pulls)
    expect(pool.fours.map(p => p.pity)).toEqual([11, 1])
    expect(pool.pity4).toBe(0)
    expect(ongoingInterval(pulls, 4)).toBe(2)
    expect(ongoingInterval(pulls, 5)).toBe(0)
    const html = renderToStaticMarkup(
      <WishBars
        rank={4}
        rows={card.seconds}
        total={pool.total}
        current={ongoingInterval(pulls, 4)}
        nominal={10}
        versions
      />,
    )
    expect(html).toContain(a.barScale(11))
    const historicalWidths = [...html.matchAll(/<li>(.*?)<\/li>/gs)].map(([, row]) =>
      Number(/<i style="width:([\d.]+)%"/.exec(row ?? "")?.[1]),
    )
    expect(historicalWidths).toHaveLength(2)
    expect(historicalWidths[0]).toBe(100)
    expect(historicalWidths[1]).toBeCloseTo(100 / 11, 5)
    expect(html).toContain("≥1")
    expect(html).toContain(a.intervalEdge)
    expect(html).not.toContain(a.unknownVersion)
    expect(html.indexOf("[Drop 11]")).toBeLessThan(html.indexOf("[Drop 0]"))
    expect(html).not.toContain(zh.wishes.tags.guaranteed)
  })

  it("distinguishes a known zero from an empty archive and marks an unfinished interval with no matching drop", () => {
    const render = (rows: ReturnType<typeof pullsByPool>["standard"]) => {
      const pool = summarize("standard", rows)
      return renderToStaticMarkup(
        <WishBars
          rank={5}
          rows={poolCard(pool, rows).tops}
          total={pool.total}
          current={ongoingInterval(rows, 5)}
          nominal={90}
          versions
        />,
      )
    }
    const rows = pullsByPool([record(0, 0, 200), record(1, 3, 200), record(2, 5, 200)]).standard
    expect(render([])).toContain(zh.number.missing)
    expect(render(rows.slice(0, 2))).toContain("≥2")
    expect(render(rows)).toMatch(/wish-bars-count">0</)
    expect(render(rows)).toContain("≥3")
  })

  it("lists every row, scales to the longest and never assigns an unknown row to a known version", () => {
    const rows = Array.from({ length: PAGE_SIZE + 3 }, (_, i) => ({
      id: String(9007199254740993n + BigInt(i)),
      pity: i === PAGE_SIZE + 2 ? 120 : i + 1,
      time: Date.UTC(2000, 0, i + 1),
      rank: 5,
      name: `[Entry ${i === PAGE_SIZE + 2 ? 120 : i + 1}]`,
      version: i < 2 ? "7.1" : undefined,
    }))
    const html = renderToStaticMarkup(
      <WishBars rank={5} rows={rows} total={260} current={0} nominal={90} versions />,
    )
    expect(html).toContain(a.barScale(120))
    expect(html).toContain("[Entry 12]")
    expect(html).toContain("[Entry 13]")
    expect(html).toContain(a.intervalEdge)
    expect(html).toContain(a.barVersion("7.1"))
    expect(html).toContain(a.unknownVersion)
    expect(html.indexOf(a.unknownVersion)).toBeLessThan(html.indexOf("[Entry 3]"))
  })

  it("marks featured five-stars UP, Radiance by its name and a lost 50/50 not at all", () => {
    const tags = ["won", "guaranteed", "lost", "radiance", undefined] as const
    const rows = tags.map((tag, i) => ({
      id: String(i),
      pity: 10,
      time: Date.UTC(2000, 0, i + 1),
      rank: 5,
      name: `[Entry ${i}]`,
      tag,
    }))
    const html = renderToStaticMarkup(
      <WishBars rank={5} rows={rows} total={50} current={0} nominal={90} versions={false} />,
    )
    const { up, radiance } = zh.wishes.tags
    const marks = [...html.matchAll(/<li>(.*?)<\/li>/gs)].map(
      ([, row]) => /<\/strong><span[^>]*>(.*?)</.exec(row ?? "")?.[1],
    )
    expect(marks).toEqual([up, up, undefined, radiance, undefined])
  })

  it("puts the same marks on the grid's icons, Radiance by its short name", () => {
    const { up, radianceShort } = zh.wishes.tags
    const badge = (tag?: Tag) => />(.*)</.exec(renderToStaticMarkup(<PullBadge tag={tag} />))?.[1]
    expect((["won", "guaranteed", "lost", "radiance", undefined] as const).map(badge)).toEqual([
      up,
      up,
      undefined,
      radianceShort,
      undefined,
    ])
  })
})
