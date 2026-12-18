// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Account } from "@/domain/account"
import type { ActivityGroup } from "@/domain/activities"
import { allStars, currentStygian } from "@/domain/challenges"
import {
  currentBosses,
  currentCommissions,
  currentWelkin,
  formatDuration,
  RESIN_CAP,
  realmReachesAt,
  resinReachesAt,
} from "@/domain/daily"
import {
  gameDayStart,
  lastDailyReset,
  lastWeeklyReset,
  nextDailyReset,
  nextWeeklyReset,
  serverMonthDay,
  serverZone,
  type Zone,
} from "@/domain/gameTime"
import { lookup } from "@/domain/names"
import { abyssPeriodAt, stygianSeasons, theaterEnd } from "@/domain/overviewData"
import { type LeadSetting, leadMs, type ReminderSettings } from "@/domain/reminderSettings"
import { isPending, onTodo, rowCountdown, rowName, type TasksDoc, taskRows } from "@/domain/tasks"
import { HISTORY_KEPT, WAITING_LAST_CALL, WAITING_STALE, type WaitingWishes } from "@/domain/wishes"
import { text } from "@/i18n"
import type { GameNotice } from "@/lib/backend/notices"
import { formatMonthDay, formatNumber, formatTime } from "@/lib/format"
import type { NewMessage } from "@/stores/messageStore"

/**
 * A reminder that came on its own, as resin reaching an amount, is recorded
 * when the app opens if it came due this recently; older ones are likely out of date.
 */
export const CATCH_UP = 12 * 3_600_000

/** A reminder is recorded at `message.at` or later, but not from `until` on. */
export type Reminder = { message: NewMessage; until: number }

export type ReminderInput = {
  account: Account
  /** When the account's snapshot was taken; what it says is counted on from then. */
  takenAt: number
  /** The account's token, never its UID. */
  token: number
  settings: ReminderSettings
  /** The account's to-do ticks and own tasks; none while not read, which leaves out the to-do's. */
  tasks: TasksDoc | null
  /** The game's notices, for events only they list. */
  notices?: readonly GameNotice[]
  /** The event groups the to-do card hides: their events get no reminder. */
  hiddenGroups: ReadonlySet<ActivityGroup>
  /**
   * When the snapshots first had the Realm Currency they have now. It is counted on from then:
   * while playing a snapshot comes every 15 s, and the count need not change with them.
   */
  realmSince?: number
  now: number
}

/**
 * The account's reminders that are on, each at the time it comes due, as
 * known at `now`. Those that come before a period ends are of the period
 * running at `now`, and only while what they are about is not done; a
 * snapshot from before the period began counts as nothing done in it. Ids
 * carry the account's token and the time or period, so the same reminder
 * from a newer snapshot is not recorded twice and another account's is.
 */
export function reminders(input: ReminderInput): Reminder[] {
  const { account, takenAt, token, settings: s, now } = input
  const zone = serverZone(account.player?.uid)
  const t = text.reminders.messages
  const tasks = account.tasks
  const out: Reminder[] = []
  const remind = (id: string, at: number, until: number, title: string, body: string) => {
    out.push({
      message: {
        id: `${token}:${id}`,
        kind: "remind",
        title,
        body,
        at,
        page: "overview",
        account: token,
      },
      until,
    })
  }
  /** Before `end` by the setting's lead, but not before the period began. */
  const before = (setting: LeadSetting, start: number, end: number) =>
    Math.max(start, end - leadMs(setting.lead))

  if (s.resin.on && tasks?.resin) {
    const target = Math.min(s.resin.amount, RESIN_CAP)
    const at = resinReachesAt(tasks.resin, target)
    if (at !== undefined) {
      // Told as of now, as one recorded late may find resin full already.
      const left = (resinReachesAt(tasks.resin, RESIN_CAP) ?? at) - Math.max(at, now)
      remind(
        `resin:${at}`,
        at,
        at + CATCH_UP,
        target >= RESIN_CAP ? t.resinFull : t.resinReached(target),
        left > 0 ? t.resinReachedBody(formatDuration(left)) : t.resinFullBody(RESIN_CAP),
      )
    }
  }

  const realm = tasks?.realm
  if (s.realm.on && realm && realm.limit > 0) {
    const target = Math.min(s.realm.amount, realm.limit)
    const at = realmReachesAt(realm, input.realmSince ?? takenAt, target)
    // Where the count is counted on from can move (realmSince starts over with the app), so
    // the id is the reading and the target: one reminder each.
    if (at !== undefined) {
      remind(
        `realm:${realm.value}/${realm.limit}/${realm.comfort}:${target}`,
        at,
        at + CATCH_UP,
        target >= realm.limit ? t.realmFull : t.realmReached(formatNumber(target)),
        t.realmBody(formatNumber(target), formatNumber(realm.limit)),
      )
    }
  }

  const commissions = tasks?.commissions
  if (s.commissions.on && commissions && commissions.total > 0) {
    const end = nextDailyReset(now, zone)
    const { finished, total, claimed } = currentCommissions(commissions, takenAt, now, zone)
    if (!claimed) {
      remind(
        `commissions:${end}`,
        before(s.commissions, lastDailyReset(now, zone), end),
        end,
        finished >= total ? t.commissionsUnclaimed : t.commissionsLeft,
        t.commissionsBody(finished, total, formatTime(end)),
      )
    }
  }

  const bosses = tasks?.weeklyBosses
  if (s.bosses.on && bosses) {
    const end = nextWeeklyReset(now, zone)
    const { left } = currentBosses(bosses, takenAt, now, zone)
    if (left > 0) {
      remind(
        `bosses:${end}`,
        before(s.bosses, lastWeeklyReset(now, zone), end),
        end,
        t.bossesLeft(left),
        t.bossesBody(when(end)),
      )
    }
  }

  const expeditions = tasks?.expeditions ?? []
  const lastDone = Math.max(...expeditions.map(e => e.doneAt))
  if (s.expeditions.on && s.expeditions.each) {
    // Those done at the same moment come as one.
    for (const at of new Set(expeditions.map(e => e.doneAt))) {
      if (at <= takenAt) continue
      const done = expeditions.filter(e => e.doneAt === at)
      const names = done.flatMap(e => (e.character ? [lookup("characters", e.character).name] : []))
      remind(
        `expedition:${at}`,
        at,
        at + CATCH_UP,
        t.expeditionDone,
        names.length === done.length
          ? t.expeditionDoneBody(names.join(t.nameSeparator))
          : t.expeditionsDoneBody(done.length),
      )
    }
  } else if (s.expeditions.on && expeditions.length > 0 && lastDone > takenAt) {
    remind(
      `expeditions:${lastDone}`,
      lastDone,
      lastDone + CATCH_UP,
      t.expeditionsDone,
      t.expeditionsDoneBody(expeditions.length),
    )
  }

  const readyAt = tasks?.transformer?.readyAt
  if (s.transformer.on && readyAt !== undefined && readyAt > takenAt) {
    remind(
      `transformer:${readyAt}`,
      readyAt,
      readyAt + CATCH_UP,
      t.transformerReady,
      t.transformerReadyBody,
    )
  }

  const days = tasks?.welkin?.days ?? 0
  if (s.welkin.on && days > 0) {
    const { endsAt } = currentWelkin(days, takenAt, takenAt, zone)
    const at = before(s.welkin, takenAt, endsAt)
    remind(
      `welkin:${endsAt}`,
      at,
      endsAt,
      t.welkinEnding,
      t.welkinEndingBody(
        currentWelkin(days, takenAt, Math.max(at, now), zone).days,
        serverMonthDay(endsAt, zone),
      ),
    )
  }

  // A snapshot from an earlier period still shows the challenge is open to the account.
  const abyss = tasks?.abyss
  if (s.abyss.on && abyss) {
    // The export ends a period a second before the table starts the next, so the table's
    // period is taken where it has one: the same period keeps one id. The table's times are
    // moved to the account's server, whose period starts with the export's.
    const period = abyssPeriodAt(now, zone) ?? (abyss.end > now ? abyss : undefined)
    const current = period?.start === abyss.start
    if (period && !(current && allStars(abyss.stars, abyss.maxStars))) {
      remind(
        `abyss:${period.end}`,
        before(s.abyss, period.start, period.end),
        period.end,
        t.abyssEnding,
        current
          ? t.starsBody(abyss.stars, abyss.maxStars, when(period.end))
          : t.notReadBody(when(period.end)),
      )
    }
  }

  const theater = account.endgame?.theater
  if (s.theater.on && theater) {
    let season = theater.season
    let end = theaterEnd(season, zone)
    while (end !== undefined && end <= now) {
      season += 1
      end = theaterEnd(season, zone)
    }
    const start = theaterEnd(season - 1, zone)
    const record = season === theater.season ? theater : undefined
    const done = record !== undefined && allStars(record.stars, record.maxStars)
    if (end !== undefined && start !== undefined && !done) {
      remind(
        `theater:${end}`,
        before(s.theater, start, end),
        end,
        t.theaterEnding,
        !record
          ? t.notReadBody(when(end))
          : record.acts === 0 || record.maxStars === 0
            ? t.notStartedBody(when(end))
            : t.starsBody(record.stars, record.maxStars, when(end)),
      )
    }
  }

  const stygian = account.endgame?.stygian
  if (s.stygian.on && stygian) {
    const { end, begin, cleared } = currentStygian(
      stygian,
      stygianSeasons(zone),
      now,
      account.events,
    )
    if (begin !== undefined && end !== undefined && !cleared) {
      remind(
        `stygian:${end}`,
        before(s.stygian, begin, end),
        end,
        t.stygianEnding,
        t.stygianBody(when(end)),
      )
    }
  }

  if (input.tasks) {
    for (const row of taskRows(account, input.tasks, now, input.notices)) {
      const setting =
        row.kind === "standing"
          ? row.task === "arRewards"
            ? undefined
            : s[row.task]
          : row.kind === "event"
            ? input.hiddenGroups.has(row.group)
              ? undefined
              : s.events
            : s.custom
      const end = rowCountdown(row)
      if (!setting?.on || end === undefined || !onTodo(row) || !isPending(row)) continue
      const name = rowName(row)
      remind(
        `task:${row.id}:${end}`,
        before(setting, gameDayStart(Number(row.periodKey), zone), end),
        end,
        row.kind === "standing"
          ? t.standingEnding(name)
          : row.kind === "event"
            ? t.eventEnding(name)
            : t.customEnding(name),
        row.kind === "standing"
          ? t.standingBody(when(end))
          : row.kind === "event"
            ? t.eventBody(when(end))
            : t.customBody(when(end)),
      )
    }
  }

  return out
}

/**
 * That the account's wishes seen as they were made still wait for their official records: after
 * a week, and once more before the game no longer has them.
 */
export function wishReminders({ count, oldest }: WaitingWishes, token: number): Reminder[] {
  const t = text.reminders.messages
  const remind = (after: number, until: number, kind: "warn" | "danger", title: string) => ({
    message: {
      id: `${token}:wishes:${oldest}:${after}`,
      kind,
      title,
      body: t.wishesWaitingBody,
      at: oldest + after,
      page: "wishes" as const,
      account: token,
    },
    until: oldest + until,
  })
  return [
    remind(WAITING_STALE, WAITING_LAST_CALL, "warn", t.wishesWaiting(count)),
    remind(WAITING_LAST_CALL, HISTORY_KEPT, "danger", t.wishesLastCall(count)),
  ]
}

/** Reminders to record at `now`: due, and not past their `until`. */
export function dueReminders(list: readonly Reminder[], now: number) {
  return list.filter(r => r.message.at <= now && now < r.until).map(r => r.message)
}

/**
 * When to look again after `now`: the next reminder to come due, or the next
 * daily reset, where periods start over; at the latest an hour on, as timers
 * can fire late after the computer sleeps.
 */
export function nextCheck(list: readonly Reminder[], now: number, zone: Zone) {
  const later = list.map(r => r.message.at).filter(at => at > now)
  return Math.min(now + 3_600_000, nextDailyReset(now, zone), ...later)
}

function when(ms: number) {
  return `${formatMonthDay(ms)} ${formatTime(ms)}`
}
