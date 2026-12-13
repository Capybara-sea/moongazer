// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Whether a challenge period is done, and which Stygian Onslaught season is running. */

import type { StygianRecord } from "@/domain/account"
import type { GameEvent } from "@/domain/accountTasks"
import { activity } from "@/domain/activities"
import type { StygianSeason } from "@/domain/overviewData"

/** A Stygian Onslaught season is done with every fight won at this difficulty or harder. */
const STYGIAN_DONE = 5
/** The Stygian Onslaught's event type in the game's data. */
const STYGIAN_EVENT = "LEY_LINE_CHALLENGE"

/** Every star the period offers is won: the Abyss's 36, or the chosen theater difficulty's. */
export function allStars(stars: number, maxStars: number) {
  return maxStars > 0 && stars >= maxStars
}

/**
 * The Stygian Onslaught season running at `at`, the first to end after it
 * (seasons do not overlap), with the latest record of it and whether any of
 * its records is a full clear. Past the table's last season the running one
 * is not in the table: then its records are those of seasons the table lacks.
 *
 * The table's end can run past the real one, which only the game's event
 * gives: while the snapshot's events list it, the season is the one running
 * at the event's middle and it ends with the event.
 */
export function currentStygian(
  records: StygianRecord[] | undefined,
  seasons: readonly StygianSeason[],
  at: number,
  events: readonly GameEvent[] = [],
) {
  const event = events.find(
    e => e.start <= at && at < e.end && activity(e.id).type === STYGIAN_EVENT,
  )
  const within = event ? (event.start + event.end) / 2 : at
  let running: StygianSeason | undefined
  for (const season of seasons) {
    if (season.end > within && (!running || season.end < running.end)) running = season
  }
  const known = new Set(seasons.map(s => s.season))
  let record: StygianRecord | undefined
  let cleared = false
  for (const r of records ?? []) {
    const ofRunning = running ? r.season === running.season : !known.has(r.season)
    if (!ofRunning) continue
    if (!record || r.at > record.at) record = r
    if (stygianDone(r)) cleared = true
  }
  return { end: event?.end ?? running?.end, begin: running?.begin, record, cleared }
}

/** Every fight won at `STYGIAN_DONE` or harder. */
function stygianDone(record: StygianRecord) {
  return (
    record.difficulty >= STYGIAN_DONE &&
    record.fights.length > 0 &&
    record.fights.every(fight => fight.done)
  )
}
