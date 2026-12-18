// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { uidRegion } from "@/domain/gameClient"

/**
 * The servers' resets: daily at 04:00 on the server's clock, weekly on Monday
 * at that time and monthly on the 1st; and the dates the game writes. Each
 * server keeps its own clock all year, with no daylight saving: UTC-5 for
 * America, UTC+1 for Europe, UTC+8 for the rest. None of this depends on the
 * PC's time zone: the servers' clocks are kept here alone, and lib/format
 * writes times on the PC's.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR
const RESET_HOUR = 4

/** A server's clock, as hours ahead of UTC. */
export type Zone = number

/** China's servers, whose clock the game data's dates are on. */
export const CHINA: Zone = 8

/** The clock of the server a UID plays on; China's when the UID is not known. */
export function serverZone(uid: number | null | undefined): Zone {
  switch (uidRegion(uid ?? null)) {
    case "os_usa":
      return -5
    case "os_euro":
      return 1
    default:
      return CHINA
  }
}

/** The zone less the 4 hours a game day lags the calendar day. */
const shift = (zone: Zone) => (zone - RESET_HOUR) * HOUR

/**
 * The game day `now` falls in, as days since 1 January 1970: day n is the
 * date n days after it, from 04:00 that day to 04:00 the next.
 */
export function gameDay(now: number, zone: Zone) {
  return Math.floor((now + shift(zone)) / DAY)
}

/** When game day `day` begins. */
export function gameDayStart(day: number, zone: Zone) {
  return day * DAY - shift(zone)
}

/** The game's day of the week at `now`: 0 is Monday, 6 Sunday; days turn at the daily reset. */
export function gameWeekday(now: number, zone: Zone) {
  // 1 January 1970 was a Thursday.
  return (((gameDay(now, zone) + 3) % 7) + 7) % 7
}

/** The latest daily reset at or before `now` (unix milliseconds). */
export function lastDailyReset(now: number, zone: Zone) {
  return gameDayStart(gameDay(now, zone), zone)
}

/** The latest weekly reset at or before `now`. */
export function lastWeeklyReset(now: number, zone: Zone) {
  return gameDayStart(gameDay(now, zone) - gameWeekday(now, zone), zone)
}

export function nextDailyReset(now: number, zone: Zone) {
  return lastDailyReset(now, zone) + DAY
}

export function nextWeeklyReset(now: number, zone: Zone) {
  return lastWeeklyReset(now, zone) + 7 * DAY
}

/** 04:00 on day `on` of the month `months` after the one `now` falls in, on the server's clock. */
function monthDay(now: number, zone: Zone, months: number, on: number) {
  const local = new Date(now + zone * HOUR)
  return (
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + months, on, RESET_HOUR) - zone * HOUR
  )
}

/** The latest monthly reset at or before `now`: day `on` (the 1st unless given) at 04:00. */
export function lastMonthlyReset(now: number, zone: Zone, on = 1) {
  const reset = monthDay(now, zone, 0, on)
  return reset <= now ? reset : monthDay(now, zone, -1, on)
}

/** The first monthly reset after `now`. */
export function nextMonthlyReset(now: number, zone: Zone, on = 1) {
  const reset = monthDay(now, zone, 0, on)
  return reset > now ? reset : monthDay(now, zone, 1, on)
}

/** The game day of a date. */
export function gameDayOf(year: number, month: number, day: number) {
  return Date.UTC(year, month - 1, day) / DAY
}

/** The date of game day `day`, the same on every server. */
export function gameDayDate(day: number) {
  const date = new Date(day * DAY)
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
}

/** The game's date at `now`: before 04:00 it is still the day before. Weekday 0 is Monday. */
export function gameDate(now: number, zone: Zone) {
  return { ...gameDayDate(gameDay(now, zone)), weekday: gameWeekday(now, zone) }
}

/**
 * The date on the server's clock at `ms`, turning at midnight there: the date
 * the game writes for an event, a period or a version. Weekday 0 is Monday.
 */
export function serverDate(ms: number, zone: Zone) {
  const date = new Date(ms + zone * HOUR)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: (date.getUTCDay() + 6) % 7,
  }
}

/** Midnight on the server's clock at or before `ms`. */
export function serverMidnight(ms: number, zone: Zone) {
  return Math.floor((ms + zone * HOUR) / DAY) * DAY - zone * HOUR
}

const pad = (n: number) => String(n).padStart(2, "0")

/** "11-04", on the server's clock. */
export function serverMonthDay(ms: number, zone: Zone) {
  const { month, day } = serverDate(ms, zone)
  return `${pad(month)}-${pad(day)}`
}

/** "2026-11-04", on the server's clock. */
export function serverDay(ms: number, zone: Zone) {
  return `${serverDate(ms, zone).year}-${serverMonthDay(ms, zone)}`
}

/**
 * When a time the game data gives on China's clock comes on the server `zone`:
 * the Spiral Abyss, the Imaginarium Theater and Stygian Onslaught open and end
 * at the same clock time on every server.
 */
export function onServer(chinaMs: number, zone: Zone) {
  return chinaMs + (CHINA - zone) * HOUR
}

/** Daily resets after `from` up to and including `to`. */
export function dailyResetsBetween(from: number, to: number, zone: Zone) {
  return Math.max(0, gameDay(to, zone) - gameDay(from, zone))
}
