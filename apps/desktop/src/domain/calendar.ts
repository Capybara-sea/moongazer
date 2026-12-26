// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The versions, as estimated: 7.2 came out on 4 November 2026, and one has
 * come every 42 days since 5.3, the update's maintenance starting at 06:00 UTC+8.
 */

import { CHINA, gameDayOf, gameDayStart } from "@/domain/gameTime"

const HOUR = 3_600_000
const VERSION_DAYS = 42
const ANCHOR_DAY = gameDayOf(2026, 11, 4)
/** 06:00 is two hours into the game day. */
const MAINTENANCE = 2 * HOUR

export type Span = { start: number; end: number }

/** The version running at `now`, from its update to the next, as estimated. */
export function versionSpan(now: number): Span {
  const update = (n: number) => gameDayStart(ANCHOR_DAY + n * VERSION_DAYS, CHINA) + MAINTENANCE
  let n = Math.floor((now - update(0)) / (VERSION_DAYS * 24 * HOUR))
  // The estimate's days are game days, so step past any rounding at the edges.
  while (update(n) > now) n--
  while (update(n + 1) <= now) n++
  return { start: update(n), end: update(n + 1) }
}
