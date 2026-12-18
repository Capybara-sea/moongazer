// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import {
  CHINA,
  dailyResetsBetween,
  gameDate,
  gameDay,
  gameDayOf,
  gameDayStart,
  lastDailyReset,
  lastMonthlyReset,
  lastWeeklyReset,
  nextDailyReset,
  nextMonthlyReset,
  nextWeeklyReset,
  onServer,
  serverDate,
  serverDay,
  serverMidnight,
  serverMonthDay,
  serverZone,
} from "./gameTime"

describe("servers' clocks", () => {
  it("dates days and finds midnight on the server's clock", () => {
    // 03:00 UTC on Monday 16 November: still Sunday in America.
    const at = Date.UTC(2026, 10, 16, 3)
    expect(serverDate(at, -5)).toMatchObject({ day: 15, weekday: 6 })
    expect(serverDate(at, CHINA)).toMatchObject({ day: 16, weekday: 0 })
    expect(serverMidnight(at, -5)).toBe(Date.UTC(2026, 10, 15, 5))
    expect(serverMidnight(at, CHINA)).toBe(Date.UTC(2026, 10, 15, 16))
    // 04:00 on China's clock is 04:00 on America's 13 hours later.
    expect(onServer(Date.UTC(2026, 10, 15, 20), -5)).toBe(Date.UTC(2026, 10, 16, 9))
  })

  it("resets daily at 04:00 on the account's server, all year", () => {
    // America UTC-5, Europe UTC+1, the rest UTC+8; July and January alike.
    for (const month of [0, 6]) {
      const at = Date.UTC(2026, month, 15, 12)
      expect(lastDailyReset(at, serverZone(600_000_007))).toBe(Date.UTC(2026, month, 15, 9))
      expect(lastDailyReset(at, serverZone(1_600_000_007))).toBe(Date.UTC(2026, month, 15, 9))
      expect(lastDailyReset(at, serverZone(700_000_007))).toBe(Date.UTC(2026, month, 15, 3))
      expect(lastDailyReset(at, serverZone(1_700_000_007))).toBe(Date.UTC(2026, month, 15, 3))
      expect(lastDailyReset(at, serverZone(800_000_007))).toBe(Date.UTC(2026, month, 14, 20))
      expect(lastDailyReset(at, serverZone(null))).toBe(Date.UTC(2026, month, 14, 20))
    }
  })

  it("starts the week and the month at the server's 04:00", () => {
    const america = serverZone(600_000_007)
    // 2026-11-16 is a Monday: 04:00 UTC-5 is 09:00 UTC.
    expect(lastWeeklyReset(Date.UTC(2026, 10, 16, 8), america)).toBe(Date.UTC(2026, 10, 9, 9))
    expect(nextWeeklyReset(Date.UTC(2026, 10, 16, 8), america)).toBe(Date.UTC(2026, 10, 16, 9))
    expect(lastMonthlyReset(Date.UTC(2026, 11, 1, 8), america)).toBe(Date.UTC(2026, 10, 1, 9))
    expect(nextMonthlyReset(Date.UTC(2026, 11, 1, 8), america)).toBe(Date.UTC(2026, 11, 1, 9))
    expect(gameDate(Date.UTC(2026, 10, 16, 8), america)).toMatchObject({ day: 15, weekday: 6 })
    expect(gameDate(Date.UTC(2026, 10, 16, 9), america)).toMatchObject({ day: 16, weekday: 0 })
  })
})

/** A moment given in China time (UTC+8). */
const cst = (month: number, day: number, hour: number, minute = 0) =>
  Date.UTC(2026, month - 1, day, hour - 8, minute)

describe("server resets", () => {
  it("resets daily at 04:00 China time", () => {
    expect(lastDailyReset(cst(11, 17, 3, 59), CHINA)).toBe(cst(11, 16, 4))
    expect(lastDailyReset(cst(11, 17, 4), CHINA)).toBe(cst(11, 17, 4))
    expect(lastDailyReset(cst(11, 17, 23), CHINA)).toBe(cst(11, 17, 4))
  })

  it("resets weekly on Monday at 04:00 China time", () => {
    // 2026-11-16 is a Monday.
    expect(lastWeeklyReset(cst(11, 16, 3), CHINA)).toBe(cst(11, 9, 4))
    expect(lastWeeklyReset(cst(11, 16, 4), CHINA)).toBe(cst(11, 16, 4))
    expect(lastWeeklyReset(cst(11, 22, 23), CHINA)).toBe(cst(11, 16, 4))
  })

  it("counts the daily resets between two moments", () => {
    expect(dailyResetsBetween(cst(11, 17, 3), cst(11, 17, 5), CHINA)).toBe(1)
    expect(dailyResetsBetween(cst(11, 17, 5), cst(11, 17, 23), CHINA)).toBe(0)
    expect(dailyResetsBetween(cst(11, 15, 21), cst(11, 18, 9), CHINA)).toBe(3)
    expect(dailyResetsBetween(cst(11, 18, 9), cst(11, 15, 21), CHINA)).toBe(0)
  })
})

describe("next resets", () => {
  it("gives the next daily and weekly reset", () => {
    expect(nextDailyReset(cst(11, 17, 3, 59), CHINA)).toBe(cst(11, 17, 4))
    expect(nextDailyReset(cst(11, 17, 4), CHINA)).toBe(cst(11, 18, 4))
    expect(nextWeeklyReset(cst(11, 16, 3), CHINA)).toBe(cst(11, 16, 4))
    expect(nextWeeklyReset(cst(11, 16, 4), CHINA)).toBe(cst(11, 23, 4))
  })

  it("resets monthly on the 1st at 04:00 China time", () => {
    expect(lastMonthlyReset(cst(11, 1, 3, 59), CHINA)).toBe(cst(10, 1, 4))
    expect(lastMonthlyReset(cst(11, 1, 4), CHINA)).toBe(cst(11, 1, 4))
    expect(lastMonthlyReset(cst(11, 30, 23), CHINA)).toBe(cst(11, 1, 4))
    expect(nextMonthlyReset(cst(11, 1, 3, 59), CHINA)).toBe(cst(11, 1, 4))
    expect(nextMonthlyReset(cst(11, 1, 4), CHINA)).toBe(cst(12, 1, 4))
  })

  it("crosses the year and takes another day of the month", () => {
    expect(nextMonthlyReset(cst(12, 20, 12), CHINA)).toBe(Date.UTC(2027, 0, 1, -4))
    expect(lastMonthlyReset(Date.UTC(2027, 0, 1, -5), CHINA)).toBe(cst(12, 1, 4))
    expect(lastMonthlyReset(cst(11, 16, 3), CHINA, 16)).toBe(cst(10, 16, 4))
    expect(nextMonthlyReset(cst(11, 16, 4), CHINA, 16)).toBe(cst(12, 16, 4))
  })
})

describe("game days", () => {
  it("numbers game days by their date, turning at 04:00 China time", () => {
    const day = Date.UTC(2026, 10, 17) / 86_400_000
    expect(gameDay(cst(11, 17, 4), CHINA)).toBe(day)
    expect(gameDay(cst(11, 18, 3, 59), CHINA)).toBe(day)
    expect(gameDay(cst(11, 17, 3, 59), CHINA)).toBe(day - 1)
    expect(gameDayStart(day, CHINA)).toBe(cst(11, 17, 4))
    expect(gameDayOf(2026, 11, 17)).toBe(day)
  })

  it("gives the game's date, still the day before until 04:00", () => {
    // 2026-11-20 is a Friday.
    expect(gameDate(cst(11, 21, 1), CHINA)).toEqual({ year: 2026, month: 11, day: 20, weekday: 4 })
    expect(gameDate(cst(11, 21, 4), CHINA)).toEqual({ year: 2026, month: 11, day: 21, weekday: 5 })
    expect(gameDate(Date.UTC(2027, 0, 1, -5), CHINA)).toEqual({
      year: 2026,
      month: 12,
      day: 31,
      weekday: 3,
    })
  })
})

describe("dates on the server's clock", () => {
  it("writes the date in China time whatever the PC's zone, turning at midnight", () => {
    expect(serverMonthDay(cst(11, 4, 6), CHINA)).toBe("11-04")
    expect(serverMonthDay(cst(11, 4, 0), CHINA)).toBe("11-04")
    expect(serverMonthDay(cst(11, 3, 23, 59), CHINA)).toBe("11-03")
    expect(serverDay(Date.UTC(2026, 11, 31, 16), CHINA)).toBe("2027-01-01")
  })
})
