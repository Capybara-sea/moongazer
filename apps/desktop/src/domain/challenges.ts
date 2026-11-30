// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Whether a challenge period is done, and which Stygian Onslaught season is running. */

import type { StygianRecord } from "@/domain/account"
import type { StygianSeason } from "@/domain/overviewData"

/** A Stygian Onslaught season is done with every fight won at this difficulty or harder. */
const STYGIAN_DONE = 5

/** Every star the period offers is won: the Abyss's 36, or the chosen theater difficulty's. */
export function allStars(stars: number, maxStars: number) {
  return maxStars > 0 && stars >= maxStars
}

/**
 * The Stygian Onslaught season running at `at`, the first to end after it
 * (seasons do not overlap), with the latest record of it and whether any of
 * its records is a full clear. Past the table's last season the running one
 * is not in the table: then its end is unknown and its records are those of
 * seasons the table lacks.
 */
export function currentStygian(
  records: StygianRecord[] | undefined,
  seasons: readonly StygianSeason[],
  at: number,
) {
  let running: StygianSeason | undefined
  for (const season of seasons) {
    if (season.end > at && (!running || season.end < running.end)) running = season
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
  return { end: running?.end, record, cleared }
}

/** Every fight won at `STYGIAN_DONE` or harder. */
function stygianDone(record: StygianRecord) {
  return (
    record.difficulty >= STYGIAN_DONE &&
    record.fights.length > 0 &&
    record.fights.every(fight => fight.done)
  )
}
