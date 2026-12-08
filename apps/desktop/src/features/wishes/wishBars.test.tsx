// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { summarizeUgc, UGC_PITY, type UgcRecord } from "@/domain/ugcWishes"
import { HARD_PITY, pullsByPool, summarize, type WishRecord } from "@/domain/wishes"
import { zh } from "@/i18n/zh"
import {
  ODE_LAYOUTS,
  ongoingInterval,
  PAGE_SIZE,
  readLayout,
  saveLayout,
} from "./archivePresentation"
import { PoolRow } from "./PoolRow"
import { UgcPoolRow } from "./UgcPoolRow"
import { WishBars, wishBarItem } from "./WishBars"

const a = zh.wishes.archive
const record = (n: number, rank: number, gachaType = n % 2 ? 400 : 301): WishRecord => ({
  id: String(9007199254740993n + BigInt(n)),
  time: Date.UTC(2000, 0, n + 1),
  rank,
  itemId: 910000 + n,
  name: `[Drop ${n}]`,
  gachaType,
})

function useStorage() {
  const entries = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  })
  return entries
}

afterEach(() => vi.unstubAllGlobals())

describe("per-pool interval charts", () => {
  it("retains both prior defaults, recognizes existing grid and persists each mode separately", () => {
    const entries = useStorage()
    expect(readLayout("character")).toBe("sequence")
    expect(readLayout("ode:standard", ODE_LAYOUTS)).toBe("strip")
    entries.set("moongazer:wish-layout:character", "grid")
    expect(readLayout("character")).toBe("grid")
    saveLayout("standard", "bars")
    saveLayout("ode:event", "bars")
    expect(readLayout("standard")).toBe("bars")
    expect(readLayout("ode:standard", ODE_LAYOUTS)).toBe("strip")
    expect(readLayout("ode:event", ODE_LAYOUTS)).toBe("bars")
    entries.set("moongazer:wish-layout:novice", "obsolete")
    entries.set("moongazer:wish-layout:ode:event", "sequence")
    expect(readLayout("novice")).toBe("sequence")
    expect(readLayout("ode:event", ODE_LAYOUTS)).toBe("strip")
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("unavailable")
      },
    })
    expect(readLayout("weapon")).toBe("sequence")
    expect(readLayout("ode:event", ODE_LAYOUTS)).toBe("strip")
    expect(() => saveLayout("weapon", "bars")).not.toThrow()
  })

  it("uses exact-rank arrivals across both character banners and retains an observed four-star interval above ten", () => {
    const ranks = [4, ...Array<number>(9).fill(3), 5, 4, 3, 5]
    const pulls = pullsByPool(ranks.map((rank, i) => record(i, rank))).character
    const pool = summarize("character", pulls)
    expect(pool.fours.map(p => p.pity)).toEqual([11, 1])
    expect(pool.pity4).toBe(0)
    expect(ongoingInterval(pulls, 4)).toBe(2)
    expect(ongoingInterval(pulls, 5)).toBe(0)
    const html = renderToStaticMarkup(
      <WishBars
        rank={4}
        rows={pool.fours}
        total={pool.total}
        current={ongoingInterval(pulls, 4)}
        nominal={10}
        itemOf={wishBarItem}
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

  it("renders every ordinary pool's original selection by default, and novice current interval is not wishes made", () => {
    useStorage()
    const pulls = pullsByPool([record(0, 3, 100), record(1, 5, 100), record(2, 3, 100)])
    const props = { fate: { points: 0 }, onOpen: () => {} }
    for (const key of ["character", "weapon", "chronicled", "standard", "novice"] as const) {
      const rows = pulls[key]
      const pool = summarize(key, rows)
      const defaultCard = renderToStaticMarkup(<PoolRow {...props} pulls={rows} pool={pool} />)
      expect(defaultCard).toContain(`title="${a.sequence}" aria-pressed="true"`)
      expect(defaultCard).toContain(`title="${a.bars}" aria-pressed="false"`)
      saveLayout(key, "bars")
      const chart = renderToStaticMarkup(<PoolRow {...props} pulls={rows} pool={pool} />)
      expect(chart).toContain(`title="${a.bars}" aria-pressed="true"`)
      expect(chart).toContain(a.barScale(HARD_PITY[key]))
      if (key === "novice") {
        expect(pool.pity).toBe(3)
        expect(ongoingInterval(rows, 5)).toBe(1)
        expect(chart).toContain("width:5%")
      } else {
        expect(chart).toContain(zh.wishes.row.none5)
        expect(chart).not.toContain(a.intervalEdge)
      }
    }
  })

  it("distinguishes a known zero from an empty archive and marks an unfinished interval with no matching drop", () => {
    const render = (rows: ReturnType<typeof pullsByPool>["standard"]) => {
      const pool = summarize("standard", rows)
      return renderToStaticMarkup(
        <WishBars
          rank={5}
          rows={pool.fives}
          total={pool.total}
          current={ongoingInterval(rows, 5)}
          nominal={90}
          itemOf={wishBarItem}
        />,
      )
    }
    const rows = pullsByPool([record(0, 0, 200), record(1, 3, 200), record(2, 5, 200)]).standard
    expect(render([])).toContain(zh.number.missing)
    expect(render(rows.slice(0, 2))).toContain("≥2")
    expect(render(rows)).toMatch(/wish-bars-count">0</)
    expect(render(rows)).toContain("≥3")
  })

  it("bounds mounted history, scales across all pages and never assigns an unknown row to a known version", () => {
    const rows = Array.from({ length: PAGE_SIZE + 3 }, (_, i) => ({
      id: String(9007199254740993n + BigInt(i)),
      pity: i === PAGE_SIZE + 2 ? 120 : i + 1,
      time: Date.UTC(2000, 0, i + 1),
    }))
    const html = renderToStaticMarkup(
      <WishBars
        rank={5}
        rows={rows}
        total={260}
        current={0}
        nominal={90}
        itemOf={p => ({ name: `[Entry ${p.pity}]`, version: p.pity < 3 ? "7.1" : undefined })}
      />,
    )
    expect(html).toContain(a.barScale(120))
    expect(html).toContain("[Entry 12]")
    expect(html).not.toContain("[Entry 13]")
    expect(html).not.toContain(a.intervalEdge)
    expect(html).toContain(a.next)
    expect(html).toContain(a.barVersion("7.1"))
    expect(html).toContain(a.unknownVersion)
    expect(html.indexOf(a.unknownVersion)).toBeLessThan(html.indexOf("[Entry 3]"))
  })

  it("keeps both Wonderland icon strips by default and uses the native top rank rather than ordinary pity", () => {
    useStorage()
    const rows: UgcRecord[] = [
      { ...record(0, 4), op: 1000 },
      { ...record(1, 3), op: 1000 },
      { ...record(2, 5), op: 20011 },
      { ...record(3, 4), op: 20012 },
    ]
    for (const pool of summarizeUgc(rows)) {
      const strip = renderToStaticMarkup(<UgcPoolRow pool={pool} />)
      expect(strip).toContain(`title="${a.strip}" aria-pressed="true"`)
      saveLayout(`ode:${pool.key}`, "bars")
      const html = renderToStaticMarkup(<UgcPoolRow pool={pool} />)
      expect(html).toContain(`data-rank="${pool.key === "standard" ? 4 : 5}"`)
      expect(html).toContain(a.barScale(UGC_PITY))
      expect(html).toContain(pool.key === "standard" ? "[Drop 0]" : "[Drop 2]")
      expect(html).toContain(a.intervalEdge)
      expect(html).not.toContain(a.barVersion("7.1"))
      expect(html).not.toContain('role="radio"')
    }
  })
})
