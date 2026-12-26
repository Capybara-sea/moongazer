// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Account, StygianRecord } from "@/domain/account"
import { lookup } from "@/domain/names"
import { STYGIAN_SEASONS } from "@/domain/overviewData"
import { text } from "@/i18n"
import { ChallengeCard } from "./ChallengeCard"

const t = text.challenges
/** A moment of 2026 given in China time (UTC+8). */
const cst = (month: number, day: number, hour: number) => Date.UTC(2026, month - 1, day, hour - 8)

function season(id: number) {
  const found = STYGIAN_SEASONS.find(s => s.season === id)
  if (!found) throw new Error(`the table lacks Stygian season ${id}`)
  return found
}
const running = season(5269013)
const next = season(5269014)

const fight = (...team: string[]) => ({ time: 60, done: true, team })
const record = (fights: StygianRecord["fights"], of = running.season): StygianRecord => ({
  season: of,
  difficulty: 4,
  at: cst(12, 1, 12),
  fights,
})

/** The card's markup at `now`, with a snapshot just taken. Every value is made up. */
function card(now: number, stygian?: StygianRecord[], takenAt = now) {
  vi.useFakeTimers({ now })
  const account: Account = {
    characters: [],
    weapons: [],
    artifacts: [],
    materials: new Map(),
    characterInfo: new Map(),
    endgame: { stygian },
  }
  return renderToStaticMarkup(<ChallengeCard account={account} takenAt={takenAt} uid={null} />)
}

const names = (of: typeof running) => of.enemies.map(enemy => enemy.name)
/** Whether the card has `label` with all the season's enemies after it, each by name. */
function hasSeason(html: string, label: string, of: typeof running) {
  const at = html.indexOf(`>${label}</span>`)
  return at > 0 && names(of).every(name => html.includes(`>${name}</span>`, at))
}

describe("the Stygian Onslaught on the challenge card", () => {
  afterEach(() => vi.useRealTimers())

  it("shows the next season, and that it is closed, between two", () => {
    const html = card(cst(12, 17, 12), [record([fight("Furina")])])
    expect(hasSeason(html, t.nextSeason(next.name), next)).toBe(true)
    expect(html).toContain(t.closed)
    expect(html).toContain(t.period("12-23", "01-26"))
    expect(html).not.toContain(running.name)
    expect(html).not.toContain(t.stygianDifficulty(4))
  })

  it("shows the season, and why there is no record, while it is not played", () => {
    const now = cst(12, 12, 12)
    const cases: [string, string][] = [
      [card(now, []), t.notStarted],
      [card(now, undefined), t.stygianMissing],
      [card(now, [], running.begin - 1), text.snapshot.notRead],
    ]
    for (const [html, note] of cases) {
      expect(hasSeason(html, running.name, running)).toBe(true)
      expect(html).toContain(note)
      expect(html).not.toContain(t.closed)
    }
  })

  it("shows the record, then the enemies as icons only and the teams, once played", () => {
    const html = card(cst(12, 12, 12), [record([fight("Furina"), fight(), fight("Nahida")])])
    const places = [
      t.stygianDifficulty(4),
      `>${running.name}</span>`,
      ...names(running).map(name => `alt="${name}"`),
      ...["Furina", "Nahida"].map(key => `alt="${lookup("characters", key).name}"`),
    ].map(part => html.indexOf(part))
    expect(places.every(at => at > 0)).toBe(true)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
    for (const name of names(running)) expect(html).not.toContain(`>${name}</span>`)
    expect(html).not.toContain(t.notStarted)
  })

  it("shows no name or enemies of a season the table lacks", () => {
    const last = STYGIAN_SEASONS.at(-1)
    if (!last) throw new Error("the table lacks Stygian seasons")
    const now = last.next + 86_400_000
    const all = STYGIAN_SEASONS.flatMap(s => [s.name, ...names(s)])
    const unplayed = card(now, [])
    const played = card(now, [record([fight("Furina"), fight(), fight()], last.season + 1)])
    expect(unplayed).toContain(t.notStarted)
    expect(played).toContain(t.stygianDifficulty(4))
    for (const name of all) {
      expect(unplayed).not.toContain(name)
      expect(played).not.toContain(name)
    }
  })
})
