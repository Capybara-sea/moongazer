// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Game data the overview needs beyond names, from the table `cargo xtask
 * gen-data` builds: profile pictures and frames, name cards, season times and
 * line-ups, Abyss blessings, exploration totals, Realm Currency rates and the
 * hand-written city and offering names. Times are unix seconds there, on
 * China's clock, and milliseconds here, moved to the server's clock where a
 * `zone` is given.
 */

import { overview as data } from "@/domain/gameData"
import { CHINA, onServer, type Zone } from "@/domain/gameTime"
import { text } from "@/i18n"
import { type Element, isElement } from "./elements"

export type AbyssBlessing = { name: string; text: string }

type Table = {
  profilePictures: Record<string, string>
  profileFrames: Record<string, string>
  nameCards: Record<string, string>
  theater: Record<string, number>
  theaterCasts: Record<string, { elements: string[]; guests: string[]; openers: string[] }>
  stygian: Record<string, { begin: number; end: number; name: string; enemies: StygianEnemy[] }>
  abyss: Record<string, number>
  abyssBlessings: Record<string, AbyssBlessing>
  areas: Record<string, { total: number; city: number }>
  cities: Record<string, { name: string; offerings: number[] }>
  offerings: Record<string, string>
  theaterLevels: Record<string, string>
  realmRates: { comfort: number; perHour: number }[]
}

const table: Table = data

const toMs = (seconds: number | undefined) => (seconds === undefined ? undefined : seconds * 1000)

export function profilePictureIcon(id: number) {
  return table.profilePictures[String(id)]
}

/** The ring around the profile picture; none for the default frame, which no icon host has. */
export function profileFrameIcon(id: number) {
  return table.profileFrames[String(id)]
}

/** A name card's wide art. */
export function nameCardPicture(id: number) {
  return table.nameCards[String(id)]
}

export function theaterEnd(season: number, zone: Zone) {
  const end = toMs(table.theater[String(season)])
  return end === undefined ? undefined : onServer(end, zone)
}

/** Character keys: the guests are the four special guest stars, the openers the opening cast. */
export type TheaterCast = { elements: Element[]; guests: string[]; openers: string[] }

export function theaterCast(season: number): TheaterCast | undefined {
  const cast = table.theaterCasts[String(season)]
  return cast && { ...cast, elements: cast.elements.filter(isElement) }
}

/** The blessing of the Abyss period that opened at `start`, the export's `tasks.abyss.start`. */
export function abyssBlessing(start: number, zone: Zone): AbyssBlessing | undefined {
  const period = Object.keys(table.abyss).find(season => abyssStart(Number(season), zone) === start)
  return period === undefined ? undefined : table.abyssBlessings[period]
}

export type StygianEnemy = { name: string; icon: string }

/** Runs from `begin` to `end`; the season after it opens at `next`. */
export type StygianSeason = {
  season: number
  name: string
  begin: number
  end: number
  next: number
  /** One a fight. */
  enemies: StygianEnemy[]
}

/** From a Stygian Onslaught season's end to the next one's opening: 8 days and 6 hours. */
const STYGIAN_BREAK = (8 * 24 + 6) * 3_600_000

/**
 * Stygian Onslaught seasons, in order, on China's clock. The table ends a
 * season the second before the next one opens, so the real end is counted back
 * from there.
 */
export const STYGIAN_SEASONS: StygianSeason[] = Object.entries(table.stygian).map(
  ([season, { begin, end, name, enemies }]) => {
    const next = (end + 1) * 1000
    return {
      season: Number(season),
      name,
      begin: begin * 1000,
      end: next - STYGIAN_BREAK - 1000,
      next,
      enemies,
    }
  },
)

const seasonsOn = new Map<Zone, StygianSeason[]>([[CHINA, STYGIAN_SEASONS]])

/** The Stygian Onslaught seasons on the server `zone`'s clock. */
export function stygianSeasons(zone: Zone) {
  let seasons = seasonsOn.get(zone)
  if (!seasons) {
    seasons = STYGIAN_SEASONS.map(s => ({
      ...s,
      begin: onServer(s.begin, zone),
      end: onServer(s.end, zone),
      next: onServer(s.next, zone),
    }))
    seasonsOn.set(zone, seasons)
  }
  return seasons
}

/** When a Spiral Abyss period opened. */
export function abyssStart(season: number, zone: Zone) {
  const start = toMs(table.abyss[String(season)])
  return start === undefined ? undefined : onServer(start, zone)
}

const ABYSS_STARTS = Object.values(table.abyss)
  .map(start => start * 1000)
  .sort((a, b) => a - b)

/** The Spiral Abyss period running at `at`, while the table has the one after it to end it. */
export function abyssPeriodAt(at: number, zone: Zone) {
  const starts = ABYSS_STARTS.map(start => onServer(start, zone))
  const i = starts.findLastIndex(start => start <= at)
  const start = starts[i]
  const end = starts[i + 1]
  return start === undefined || end === undefined ? undefined : { start, end }
}

/** The Realm Currency an hour at `comfort` Adeptal Energy: that of the highest level it reaches. */
export function realmRate(comfort: number) {
  return table.realmRates.findLast(level => comfort >= level.comfort)?.perHour
}

export function theaterLevelName(level: number) {
  return table.theaterLevels[String(level)]
}

export type City = { id: number; name: string; offerings: { id: number; name: string }[] }

/** The cities with a Statue of The Seven, in game order. */
export const CITIES: City[] = Object.entries(table.cities)
  .map(([id, city]) => ({
    id: Number(id),
    name: city.name,
    offerings: city.offerings.map(offering => ({
      id: offering,
      name: table.offerings[String(offering)] ?? text.names.unknown(String(offering)),
    })),
  }))
  .sort((a, b) => a.id - b.id)

/**
 * A city's exploration as a fraction: the points of its areas, each capped
 * at the area's total, over the sum of those totals. Most areas report more
 * points than their total, so the cap and the weighting are estimates. Null
 * when none of the city's areas has points.
 */
export function cityExploration(city: number, explore: ReadonlyMap<number, number>) {
  let done = 0
  let total = 0
  let seen = false
  for (const [id, area] of Object.entries(table.areas)) {
    if (area.city !== city) continue
    const points = explore.get(Number(id))
    if (points !== undefined) seen = true
    done += Math.min(points ?? 0, area.total)
    total += area.total
  }
  return seen && total > 0 ? done / total : null
}
