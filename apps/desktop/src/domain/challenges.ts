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

export type StygianPeriod = {
  begin?: number
  end?: number
  /** When the next season opens; given only between two, when none is running. */
  opens?: number
  /** The season running, or the next one while none is, when the table has it. */
  season?: StygianSeason
  record?: StygianRecord
  cleared: boolean
}

/**
 * The Stygian Onslaught season running at `at`, with the best record of it
 * and whether any of its records is a full clear, or when the next one opens
 * if `at` is between two. Past the table's last season the running one is not
 * in the table: then its records are those of the latest season the table
 * lacks, it began when the last one's `next` says, and its end is unknown.
 *
 * While the snapshot's events list the game's own event as running, the
 * season is the one at the event's middle and it ends with the event.
 */
export function currentStygian(
  records: StygianRecord[] | undefined,
  seasons: readonly StygianSeason[],
  at: number,
  events: readonly GameEvent[] = [],
): StygianPeriod {
  const event = events.find(
    e => e.start <= at && at < e.end && activity(e.id).type === STYGIAN_EVENT,
  )
  const within = event ? (event.start + event.end) / 2 : at
  let running: StygianSeason | undefined
  for (const season of seasons) {
    if (season.next > within && (!running || season.next < running.next)) running = season
  }
  if (!event && running && running.end <= at) {
    const opens = running.next
    return { opens, season: seasons.find(season => season.begin === opens), cleared: false }
  }
  const known = new Set(seasons.map(s => s.season))
  const id =
    running?.season ??
    Math.max(...(records ?? []).map(r => r.season).filter(season => !known.has(season)))
  const played = (records ?? []).filter(r => r.season === id)
  return {
    begin: running?.begin ?? event?.start ?? seasons.at(-1)?.next,
    end: event?.end ?? running?.end,
    season: running,
    record: played.toSorted(byBest)[0],
    cleared: played.some(stygianDone),
  }
}

/**
 * The better record first: one with every fight won, then the harder, the one with more fights
 * won, the faster and the newer.
 */
function byBest(a: StygianRecord, b: StygianRecord) {
  const rank = (record: StygianRecord) => {
    const won = record.fights.filter(fight => fight.done)
    const time = won.reduce((sum, fight) => sum + fight.time, 0)
    return [Number(allWon(record)), record.difficulty, won.length, -time, record.at]
  }
  const other = rank(a)
  return (
    rank(b)
      .map((value, i) => value - (other[i] ?? 0))
      .find(gap => gap !== 0) ?? 0
  )
}

function allWon(record: StygianRecord) {
  return record.fights.length > 0 && record.fights.every(fight => fight.done)
}

/** Every fight won at `STYGIAN_DONE` or harder. */
function stygianDone(record: StygianRecord) {
  return record.difficulty >= STYGIAN_DONE && allWon(record)
}
