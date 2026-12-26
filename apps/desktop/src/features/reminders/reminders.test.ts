// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { type Account, parseAccount, type Tasks } from "@/domain/account"
import type { ActivityGroup } from "@/domain/activities"
import { CHINA, gameDayOf, nextDailyReset } from "@/domain/gameTime"
import { abyssPeriodAt, realmRate, STYGIAN_SEASONS, theaterEnd } from "@/domain/overviewData"
import { DEFAULT_REMINDERS, type ReminderSettings, withReminder } from "@/domain/reminderSettings"
import { EMPTY_TASKS, type TasksDoc } from "@/domain/tasks"
import { text } from "@/i18n"
import { formatMonthDay, formatTime } from "@/lib/format"
import {
  CATCH_UP,
  dueReminders,
  nextCheck,
  type Reminder,
  reminders,
  wishReminders,
} from "./reminders"

/** A moment given in China time (UTC+8). */
const cst = (month: number, day: number, hour: number, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour - 8, minute)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const t = text.reminders.messages
/** Sunday 15 November, 10:00. */
const takenAt = cst(11, 15, 10)
/** A made-up account token. */
const TOKEN = 7

/** An account with only the given parts. Every value is made up. */
function account(tasks: Tasks, parts: Partial<Account> = {}): Account {
  return {
    tasks,
    characters: [],
    weapons: [],
    artifacts: [],
    materials: new Map(),
    characterInfo: new Map(),
    ...parts,
  }
}

type Options = {
  settings?: Partial<ReminderSettings>
  doc?: TasksDoc | null
  hidden?: ActivityGroup[]
  now?: number
  token?: number
  parts?: Partial<Account>
  realmSince?: number
}

function list(tasks: Tasks, options: Options = {}) {
  return reminders({
    account: account(tasks, options.parts),
    takenAt,
    token: options.token ?? TOKEN,
    settings: { ...DEFAULT_REMINDERS, ...options.settings },
    tasks: options.doc === undefined ? EMPTY_TASKS : options.doc,
    hiddenGroups: new Set(options.hidden),
    realmSince: options.realmSince,
    now: options.now ?? takenAt,
  })
}
const kinds = (tasks: Tasks, options?: Options) =>
  list(tasks, options).map(r => r.message.id.split(":")[1])
function one(tasks: Tasks, options?: Options): Reminder {
  const [first, ...rest] = list(tasks, options)
  expect(rest).toEqual([])
  if (!first) throw new Error("no reminder")
  return first
}

describe("reminders", () => {
  it("has nothing without task data", () => {
    expect(list({})).toEqual([])
  })

  it("names the account by its token, so two accounts' same reminder are both recorded", () => {
    const tasks = { commissions: { finished: 4, total: 4, claimed: false } }
    const first = one(tasks)
    const other = one(tasks, { token: TOKEN + 1 })
    expect(first.message).toMatchObject({ account: TOKEN, kind: "remind", page: "overview" })
    expect(first.message.id.startsWith(`${TOKEN}:commissions:`)).toBe(true)
    expect(other.message.id).not.toBe(first.message.id)
  })

  it("leaves out what is turned off", () => {
    const tasks = { commissions: { finished: 0, total: 4, claimed: false } }
    const off = { commissions: { ...DEFAULT_REMINDERS.commissions, on: false } }
    expect(list(tasks, { settings: off })).toEqual([])
  })

  it("reminds when resin reaches the amount, unless it already has", () => {
    const nextAt = takenAt + 3 * MINUTE
    const at = nextAt + (160 - 100 - 1) * 8 * MINUTE
    expect(one({ resin: { value: 100, nextAt } })).toEqual({
      message: expect.objectContaining({ at, title: t.resinReached(160) }),
      until: at + CATCH_UP,
    })
    expect(kinds({ resin: { value: 160, nextAt } })).toEqual([])
    expect(kinds({ resin: { value: 200 } })).toEqual([])
    const full = { resin: { on: true, amount: 200 } }
    expect(one({ resin: { value: 190, nextAt } }, { settings: full }).message).toMatchObject({
      at: nextAt + 9 * 8 * MINUTE,
      title: t.resinFull,
    })
  })

  it("tells how long till resin is full as of the time it is recorded", () => {
    const nextAt = takenAt + 3 * MINUTE
    const fullAt = nextAt + (200 - 100 - 1) * 8 * MINUTE
    const late = one({ resin: { value: 100, nextAt } }, { now: fullAt + HOUR })
    expect(late.message.body).toBe(t.resinFullBody(200))
  })

  it("reminds when realm currency reaches the amount, the limit at most, by its Adeptal Energy", () => {
    const perHour = realmRate(20000)
    if (perHour === undefined) throw new Error("the table lacks comfort levels")
    const settings = { realm: { on: true, amount: 9999 } }
    const realm = { value: 1000, limit: 1300, comfort: 20000 }
    expect(one({ realm }, { settings }).message).toMatchObject({
      at: takenAt + Math.ceil(300 / perHour) * HOUR,
      title: t.realmFull,
    })
    expect(kinds({ realm: { ...realm, comfort: undefined } }, { settings })).toEqual([])
    expect(kinds({ realm }, { settings: { realm: { on: false, amount: 1100 } } })).toEqual([])
  })

  it("counts realm currency on from when the count was first read, not from each newer snapshot", () => {
    const perHour = realmRate(20000)
    if (perHour === undefined) throw new Error("the table lacks comfort levels")
    const settings = { realm: { on: true, amount: 9999 } }
    const realm = { value: 1000, limit: 1300, comfort: 20000 }
    const since = takenAt - 5 * HOUR
    const counted = one({ realm }, { settings, realmSince: since }).message
    expect(counted.at).toBe(since + Math.ceil(300 / perHour) * HOUR)
    // A restart counts on from a later snapshot: the same reading keeps its one reminder.
    expect(one({ realm }, { settings }).message.id).toBe(counted.id)
  })

  it("reminds of commissions before the daily reset, unless the reward is claimed", () => {
    const end = cst(11, 16, 4)
    expect(one({ commissions: { finished: 2, total: 4, claimed: false } })).toEqual({
      message: expect.objectContaining({ at: end - 4 * HOUR, title: t.commissionsLeft }),
      until: end,
    })
    expect(one({ commissions: { finished: 4, total: 4, claimed: false } }).message.title).toBe(
      t.commissionsUnclaimed,
    )
    expect(kinds({ commissions: { finished: 4, total: 4, claimed: true } })).toEqual([])
  })

  it("counts a snapshot from an earlier game day as nothing done today", () => {
    const now = cst(11, 16, 9)
    const reminder = one({ commissions: { finished: 4, total: 4, claimed: true } }, { now })
    expect(reminder.message).toMatchObject({ at: cst(11, 17, 0), title: t.commissionsLeft })
    expect(reminder.message.body).toBe(t.commissionsBody(0, 4, formatTime(cst(11, 17, 4))))
  })

  it("reminds of weekly boss discounts left before the weekly reset", () => {
    // The week of the snapshot ends on Monday the 16th; a week later all three are back.
    const bosses = { weeklyBosses: { left: 1, limit: 3 } }
    expect(one(bosses).message).toMatchObject({
      at: cst(11, 15, 4),
      title: t.bossesLeft(1),
    })
    expect(kinds({ weeklyBosses: { left: 0, limit: 3 } })).toEqual([])
    const nextWeek = one({ weeklyBosses: { left: 0, limit: 3 } }, { now: cst(11, 17, 10) })
    expect(nextWeek.message).toMatchObject({ at: cst(11, 22, 4), title: t.bossesLeft(3) })
  })

  it("has no weekly boss discounts to remind of after four claims, till the next week", () => {
    const { tasks = {} } = parseAccount({
      ...{ format: "GOOD", version: 3, leyline: 1 },
      gi_tasks: { weeklyBosses: { left: 1, used: 3, limit: 4 } },
    })
    expect(kinds(tasks)).toEqual([])
    const nextWeek = one(tasks, { now: cst(11, 17, 10) })
    expect(nextWeek.message.title).toBe(t.bossesLeft(3))
  })

  it("reminds when the last expedition is done, if turned on", () => {
    const expeditions = [{ doneAt: takenAt + HOUR }, { doneAt: takenAt + 3 * HOUR }]
    expect(kinds({ expeditions })).toEqual([])
    const settings = { expeditions: { on: true, each: false } }
    expect(one({ expeditions }, { settings }).message.at).toBe(takenAt + 3 * HOUR)
    expect(kinds({ expeditions: [{ doneAt: takenAt - HOUR }] }, { settings })).toEqual([])
  })

  it("reminds as each expedition is done, those done together as one", () => {
    const expeditions = [
      { character: "Xiangling", doneAt: takenAt + HOUR },
      { character: "Xingqiu", doneAt: takenAt + HOUR },
      { doneAt: takenAt + 3 * HOUR },
      { character: "Bennett", doneAt: takenAt - HOUR },
    ]
    const settings = { expeditions: { on: true, each: true } }
    const found = list({ expeditions }, { settings }).map(r => r.message)
    expect(found.map(m => m.at)).toEqual([takenAt + HOUR, takenAt + 3 * HOUR])
    expect(found.map(m => m.title)).toEqual([t.expeditionDone, t.expeditionDone])
    // Without a character to name, it says how many.
    expect(found[1]?.body).toBe(t.expeditionsDoneBody(1))
    expect(found[0]?.body).toContain(t.nameSeparator)
  })

  it("reminds when the transformer is ready again", () => {
    expect(one({ transformer: { usedAt: takenAt - DAY, readyAt: takenAt + DAY } }).message.at).toBe(
      takenAt + DAY,
    )
    expect(kinds({ transformer: { usedAt: 0, readyAt: takenAt - 1 } })).toEqual([])
  })

  it("reminds three days before the Welkin Moon ends, or at once with fewer left", () => {
    // 04:00 on the 15th started the snapshot's game day; ten days run out ten resets later.
    const end = cst(11, 25, 4)
    expect(one({ welkin: { days: 10 } })).toEqual({
      message: expect.objectContaining({ at: end - 3 * DAY, body: t.welkinEndingBody(3, "11-25") }),
      until: end,
    })
    expect(one({ welkin: { days: 2 } }).message.at).toBe(takenAt)
    expect(kinds({ welkin: { days: 0 } })).toEqual([])
  })

  it("reminds two days before the Abyss resets, unless every star is won", () => {
    const end = cst(12, 16, 4)
    const abyss = { start: cst(11, 16, 4), end, stars: 30, maxStars: 36 }
    const now = cst(11, 20, 12)
    expect(one({ abyss }, { now })).toEqual({
      message: expect.objectContaining({ at: end - 2 * DAY, title: t.abyssEnding }),
      until: end,
    })
    expect(kinds({ abyss: { ...abyss, stars: 36 } }, { now })).toEqual([])
  })

  it("keeps one Abyss reminder a period, though the export ends it a second before the table", () => {
    // The export's end is the next period's start less a second; the table has the start.
    const period = abyssPeriodAt(cst(11, 20, 12), CHINA)
    if (!period) throw new Error("the table lacks the Abyss period")
    const now = period.end - DAY
    const abyss = { start: period.start, end: period.end - 1000, stars: 30, maxStars: 36 }
    const fromExport = one({ abyss }, { now }).message.id
    const older = {
      start: period.start - 30 * DAY,
      end: period.start - 1000,
      stars: 36,
      maxStars: 36,
    }
    const fromTable = one({ abyss: older }, { now }).message
    expect(fromTable.id).toBe(fromExport)
    expect(fromTable.body).toBe(
      t.notReadBody(`${formatMonthDay(period.end)} ${formatTime(period.end)}`),
    )
    expect(kinds({ abyss: { ...abyss, stars: 36 } }, { now: period.end - 500 })).toEqual([])
  })

  it("reminds of the Imaginarium Theater unless every star is won, an unread season too", () => {
    // The table grows with each game version, so the season is picked from it.
    let season = 1
    while (theaterEnd(season + 1, CHINA) !== undefined) season++
    const end = theaterEnd(season, CHINA)
    if (end === undefined) throw new Error("the table lacks theater seasons")
    const now = end - 3 * DAY
    const parts = (of: number, stars: number) => ({
      endgame: { theater: { season: of, acts: 3, stars, maxStars: 10 } },
    })
    expect(one({}, { parts: parts(season, 3), now })).toEqual({
      message: expect.objectContaining({ at: end - 2 * DAY, title: t.theaterEnding }),
      until: end,
    })
    expect(list({}, { parts: parts(season, 10), now })).toEqual([])
    const notStarted = { endgame: { theater: { season, acts: 0, stars: 0, maxStars: 0 } } }
    expect(one({}, { parts: notStarted, now }).message.body).toBe(
      t.notStartedBody(`${formatMonthDay(end)} ${formatTime(end)}`),
    )
    expect(one({}, { parts: parts(season - 1, 10), now }).message.body).toBe(
      t.notReadBody(`${formatMonthDay(end)} ${formatTime(end)}`),
    )
  })

  it("counts Stygian Onslaught done with every fight won at difficulty 5 or harder", () => {
    const last = STYGIAN_SEASONS.at(-1)
    if (!last) throw new Error("the table lacks Stygian seasons")
    const now = last.end - 3 * DAY
    const parts = (difficulty: number, won = true) => ({
      endgame: {
        stygian: [
          {
            season: last.season,
            difficulty,
            at: now - DAY,
            fights: [{ time: 60, done: won, team: [] }],
          },
        ],
      },
    })
    expect(list({}, { parts: parts(5), now })).toEqual([])
    expect(list({}, { parts: parts(6, false), now }).length).toBe(1)
    expect(one({}, { parts: parts(4), now })).toEqual({
      message: expect.objectContaining({ at: last.end - 2 * DAY, title: t.stygianEnding }),
      until: last.end,
    })
  })

  it("reminds of Stygian Onslaught before its real end, and not while it is closed", () => {
    const end = cst(12, 15, 4) - 1000
    const parts = { endgame: { stygian: [] } }
    expect(one({}, { parts, now: cst(12, 14, 12) })).toEqual({
      message: expect.objectContaining({ at: end - 2 * DAY, title: t.stygianEnding }),
      until: end,
    })
    expect(list({}, { parts, now: cst(12, 15, 4) })).toEqual([])
    expect(list({}, { parts, now: cst(12, 17, 12) })).toEqual([])
    // The season that opens next ends on 26 January.
    const nextEnd = cst(12 + 1, 26, 4) - 1000
    expect(one({}, { parts, now: cst(12, 23, 10) })).toEqual({
      message: expect.objectContaining({ at: nextEnd - 2 * DAY, title: t.stygianEnding }),
      until: nextEnd,
    })
  })
})

describe("to-do reminders", () => {
  const settings: Partial<ReminderSettings> = {
    battlePass: { on: true, lead: { n: 1, unit: "days" } },
    events: { on: true, lead: { n: 2, unit: "days" } },
    custom: { on: true, lead: { n: 4, unit: "hours" } },
  }
  const now = cst(11, 20, 12)
  const weekEnd = cst(11, 23, 4)

  it("reminds of a standing task before its period ends, unless ticked", () => {
    const due = one({}, { settings, now })
    expect(due).toEqual({
      message: expect.objectContaining({
        at: weekEnd - DAY,
        title: t.standingEnding(text.tasks.standing.battlePass),
      }),
      until: weekEnd,
    })
    const ticked = {
      ...EMPTY_TASKS,
      checks: [{ taskId: "battlePass", period: String(gameDayOf(2026, 11, 16)), done: true }],
    }
    expect(list({}, { settings, now, doc: ticked })).toEqual([])
  })

  it("has none while the to-do is not read", () => {
    expect(list({}, { settings, now, doc: null })).toEqual([])
  })

  it("reminds of an event before it ends, unless its group is hidden", () => {
    const end = cst(11, 30, 4)
    const parts = { events: [{ id: 999_999, start: cst(11, 10, 10), end }] }
    const only = { ...settings, battlePass: { ...DEFAULT_REMINDERS.battlePass, on: false } }
    const found = list({}, { settings: only, now, parts })
    expect(found.map(r => r.message.at)).toEqual([end - 2 * DAY])
    expect(list({}, { settings: only, now, parts, hidden: ["limited"] })).toEqual([])
  })

  it("reminds of a custom task counted from its start day before its period ends", () => {
    const task = {
      id: "x",
      name: "Made-up task",
      repeat: "daily",
      days: 1,
      startDay: gameDayOf(2026, 11, 1),
      anchor: "start",
      note: "",
    } as const
    const only = withReminder(DEFAULT_REMINDERS, "custom", {
      on: true,
      lead: { n: 4, unit: "hours" },
    })
    const doc = { ...EMPTY_TASKS, custom: [task] }
    const end = nextDailyReset(now, CHINA)
    expect(list({}, { settings: only, now, doc }).map(r => r.message)).toEqual([
      expect.objectContaining({ at: end - 4 * HOUR, title: t.customEnding("Made-up task") }),
    ])
    const byDone = { ...doc, custom: [{ ...task, anchor: "done" as const }] }
    expect(list({}, { settings: only, now, doc: byDone })).toEqual([])
  })
})

describe("dueReminders and nextCheck", () => {
  const reminder = (id: string, at: number, until: number): Reminder => ({
    message: { id, kind: "remind", title: "", body: "", at, page: "overview" },
    until,
  })
  const found = [
    reminder("a", takenAt, takenAt + CATCH_UP),
    reminder("b", takenAt + HOUR, takenAt + 2 * DAY),
  ]

  it("records what is due and not past its until", () => {
    const ids = (now: number) => dueReminders(found, now).map(m => m.id)
    expect(ids(takenAt - 1)).toEqual([])
    expect(ids(takenAt)).toEqual(["a"])
    expect(ids(takenAt + HOUR)).toEqual(["a", "b"])
    expect(ids(takenAt + CATCH_UP)).toEqual(["b"])
    expect(ids(takenAt + 2 * DAY)).toEqual([])
  })

  it("looks again at the next one due, the next reset or within the hour", () => {
    expect(nextCheck(found, takenAt, CHINA)).toBe(takenAt + HOUR)
    expect(nextCheck([], takenAt, CHINA)).toBe(takenAt + HOUR)
    const late = cst(11, 16, 3, 30)
    expect(nextCheck([], late, CHINA)).toBe(cst(11, 16, 4))
  })
})

describe("wishes waiting for their official records", () => {
  const DAY = 86_400_000
  const oldest = Date.UTC(2026, 5, 1)
  const due = (days: number) =>
    dueReminders(wishReminders({ count: 12, oldest }, 3), oldest + days * DAY).map(m => [
      m.kind,
      m.page,
      m.account,
    ])

  it("are told of after a week, again after five months, and not once the game has lost them", () => {
    expect(due(6)).toEqual([])
    expect(due(7)).toEqual([["warn", "wishes", 3]])
    expect(due(150)).toEqual([["danger", "wishes", 3]])
    expect(due(180)).toEqual([])
  })

  it("are told of once for the same oldest wish, however many there are", () => {
    const ids = (count: number, from: number) =>
      wishReminders({ count, oldest: from }, 3).map(r => r.message.id)
    expect(ids(1, oldest)).toEqual(ids(90, oldest))
    expect(ids(1, oldest)).not.toEqual(ids(1, oldest + 1))
  })
})
