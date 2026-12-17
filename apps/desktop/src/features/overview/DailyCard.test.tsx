// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { type Account, parseAccount, type Tasks } from "@/domain/account"
import { RESIN_CAP, realmFullNote } from "@/domain/daily"
import data from "@/generated/overview.json"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { DailyCard } from "./DailyCard"

const t = text.daily

const account = (tasks: Tasks): Account => ({
  tasks,
  characters: [],
  weapons: [],
  artifacts: [],
  materials: new Map(),
  characterInfo: new Map(),
})

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

describe("DailyCard", () => {
  it("writes each bar's note under its value, and nowhere else", () => {
    const html = renderToStaticMarkup(
      <DailyCard
        account={account({
          resin: { value: RESIN_CAP },
          realm: { value: 2400, limit: 2400 },
          transformer: { usedAt: 0, readyAt: 1 },
        })}
        takenAt={Date.now()}
        uid={null}
      />,
    )
    const bars: [string, string][] = [
      [`${formatNumber(RESIN_CAP)} / ${RESIN_CAP}`, t.resinFull],
      [`${formatNumber(2400)} / ${formatNumber(2400)}`, t.realmFull],
      [t.transformerReady, t.transformerReadySince],
    ]
    for (const [value, note] of bars) {
      expect(html).toMatch(
        new RegExp(`>${literal(value)}<span[^>]*>${literal(note)}</span></span>`),
      )
      expect(html.split(note)).toHaveLength(2)
    }
  })

  it("shows three weekly boss discounts, all used, after four claims", () => {
    const four = parseAccount({
      ...{ format: "GOOD", version: 3, leyline: 1 },
      gi_tasks: { weeklyBosses: { left: 1, used: 3, limit: 4 } },
    })
    const html = renderToStaticMarkup(<DailyCard account={four} takenAt={Date.now()} uid={null} />)
    expect(html).toContain(t.bossesLeft(0, 3))
    expect(html).toContain(t.bossesUsed(3))
    expect(html.split("w-[26px]")).toHaveLength(1 + 3)
  })

  it("says when realm currency will be full from its Adeptal Energy, else how much fits", () => {
    const realm = (comfort?: number) =>
      renderToStaticMarkup(
        <DailyCard
          account={account({ realm: { value: 450, limit: 2400, comfort } })}
          takenAt={Date.now()}
          uid={null}
        />,
      )
    // The rate table is regenerated with every game version, so the level is picked from it.
    const top = data.realmRates.at(-1)
    if (!top) throw new Error("the table lacks comfort levels")
    const hours = Math.ceil(1950 / top.perHour)
    expect(realm(top.comfort)).toContain(`>${realmFullNote(hours * 3_600_000)}</span>`)
    expect(realm()).toContain(`>${t.realmRoom(formatNumber(1950))}</span>`)
  })
})
