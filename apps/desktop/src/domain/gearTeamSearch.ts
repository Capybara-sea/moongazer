// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Gearing every character of an account at once: they pick their pieces one after another, so
 * a piece goes to the first character that picks it. Takes a second or more for a full account and
 * loads miao-plugin's entries, so only the gear worker imports it.
 */

import { battleOf } from "./damage"
import {
  BY_WEIGHTS,
  buildNeed,
  buildsOf,
  CURRENT,
  type GearBuild,
  type GearData,
  type GearGoal,
  goalOf,
  LIMIT_STATS,
} from "./gear"
import { type Bearer, judgeOf, readPieces, usefulStats } from "./gearJudge"
import { gearFor, goalBuild, suggestGear } from "./gearSearch"
import {
  gearable,
  groupOf,
  lineUp,
  losesPieces,
  type MemberGear,
  type Source,
  scoredPieces,
  type Team,
  type TeamOptions,
} from "./gearTeam"
import type { Artifact } from "./good"

/**
 * The characters of `lineUp`, each with its best pieces of those still there. One left to choose is
 * not changed along with everyone, so no one is to take what it wears. That it has to choose only
 * shows at its turn: where someone before it took a piece of it, all pick again without its pieces.
 * A piece pinned to another goes there all the same.
 */
export function teamGear(account: Source, gear: GearData, options: TeamOptions): Team {
  const listed = lineUp(account, gear, options)
  const held = new Set<string>()
  while (true) {
    const team = pickInTurn(account, gear, options, listed, held)
    const taken = new Map([...team.givenTo].filter(([piece]) => !listed.pinnedTo.has(piece)))
    const robbed = team.members.filter(
      member => !member.kept && groupOf(member) === "choose" && losesPieces(member, taken),
    )
    if (robbed.length === 0) return team
    for (const { character } of robbed) held.add(character.key)
  }
}

/** Everyone picking once, no one the pieces of a character held before it has picked itself. */
function pickInTurn(
  account: Source,
  gear: GearData,
  options: TeamOptions,
  { members: listed, bench, pinnedTo }: ReturnType<typeof lineUp>,
  held: ReadonlySet<string>,
): Team {
  const givenTo = new Map(pinnedTo)
  const give = (pieces: readonly Artifact[], key: string) => {
    for (const artifact of pieces) givenTo.set(artifact, key)
  }
  for (const { character, worn, kept } of listed) if (kept) give(worn, character.key)
  const holding = new Set(
    listed.flatMap(({ character, worn }) => (held.has(character.key) ? worn : [])),
  )
  const members = listed.flatMap((each): MemberGear[] => {
    const { character, wielder, worn, kept, pins } = each
    const { key } = character
    const isOpen = (artifact: Artifact) => (givenTo.get(artifact) ?? key) === key
    const others = kept
      ? []
      : account.artifacts.filter(
          artifact =>
            artifact.location !== wielder &&
            isOpen(artifact) &&
            (pins.includes(artifact) ||
              (!holding.has(artifact) && (options.fromOthers || artifact.location === ""))),
        )
    const pool = [...worn.filter(artifact => kept || isOpen(artifact)), ...others]
    const by = kept ? CURRENT : pickedOf(gear, key)
    const member = gearOne(account, gear, each, { pool, pins }, by, options)
    if (!member) return []
    if (kept) return [member]
    for (const artifact of worn) holding.delete(artifact)
    // Not to be put on with the rest, so what is worn stays with the character, for no one to take.
    const stays = member.unadvised || (options.fromOthers && groupOf(member) === "choose")
    const picks = (member.picks ?? []).map(pick => pick.artifact)
    give(stays ? worn.filter(isOpen) : picks, key)
    return [member]
  })
  return { members, bench, givenTo }
}

export type Each = ReturnType<typeof gearable>[number]

/** The way the player picked to gear a character by, if any. */
export const pickedOf = (gear: GearData, key: string) =>
  Object.hasOwn(gear.picked, key) ? gear.picked[key] : undefined

/** One character with its best pieces of a pool, those pinned among them, geared by `by`. */
export function gearOne(
  account: Source,
  gear: GearData,
  each: Each,
  { pool, pins }: { pool: readonly Artifact[]; pins: readonly Artifact[] },
  by: string | undefined,
  { expected }: Pick<TeamOptions, "expected">,
): MemberGear | undefined {
  const { character, weapon, worn, weights } = each
  const { key } = character
  const bearer = bearerOf(account, each, expected)
  const builds = buildsOf(gear, key)
  const geared = gearFor({ ...bearer, pool, pins }, builds, by)
  if (!geared) return undefined
  const goal = goalOf(character, goalBuild(builds, by, geared.by))
  const judge = geared.now.kind === BY_WEIGHTS ? undefined : judgeOf(bearer, goal)
  const scored = (pieces: readonly Artifact[]) =>
    scoredPieces(character, weapon, pieces, weights, expected)
  return {
    ...geared,
    character,
    kept: gear.kept.includes(key),
    pins: pins.map(({ slotKey }) => slotKey),
    worn: scored(worn),
    picks: geared.picks && scored(geared.picks),
    useful: judge ? usefulStats(judge, geared.picks ?? worn, goal) : [...LIMIT_STATS],
  }
}

export function bearerOf(
  account: Source,
  { character, weapon, weights, worn, wielder }: Each,
  expected: boolean,
) {
  const gains = wielder === "Traveler" ? account.travelerGains : undefined
  return { character, weapon, weights, worn, expected, gains }
}

/** What a character's builds can be picked by, and what each comes to. */
export type BuildGoals = {
  /** The titles of the entries the character can be geared by. */
  entries: string[]
  /** By build id. */
  builds: Record<string, BuildGoal>
}
export type BuildGoal = {
  /** The entry the build goes by, by its title, or BY_WEIGHTS. */
  entry: string
  /** The CRIT Rate on the panel that battle fills up to 100; none for an entry that cannot crit. */
  autoCap?: number
  /** The same for frozen enemies, for a build of four of Blizzard Strayer; none where it is 0. */
  frozenCap?: number
}

/** What four pieces of Blizzard Strayer add to CRIT Rate against frozen enemies. */
const FROZEN_CRIT = 40

const freezes = (build: GearBuild) =>
  buildNeed(build).sets.some(({ key, count }) => key === "BlizzardStrayer" && count === 4)

/** From no pieces at all: entries count from none to half of what the set adds. */
function frozenCapOf(bearer: Bearer, goal: GearGoal) {
  const judge = judgeOf(bearer, goal)
  const bare = judge && readPieces(judge, []).autoCap
  return bare === undefined ? undefined : Math.max(0, Math.round(bare) - FROZEN_CRIT) || undefined
}

/** What a character's builds go by, with the pieces no one else wears. */
export function buildGoals(
  account: Source,
  gear: GearData,
  characterKey: string,
  { expected }: Pick<TeamOptions, "expected">,
): BuildGoals {
  const each = gearable(account, gear).find(({ character }) => character.key === characterKey)
  if (!each) return { entries: [], builds: {} }
  const { character, weapon, wielder } = each
  const pool = account.artifacts.filter(({ location }) => location === "" || location === wielder)
  const wanted = { ...bearerOf(account, each, expected), pool }
  const builds = buildsOf(gear, characterKey).flatMap(build => {
    const goal = goalOf(character, build)
    const found = suggestGear(wanted, buildNeed(build), goal, true)
    const reading = found?.closest ?? found?.next ?? found?.now
    if (!reading) return []
    const { entry, autoCap } = reading
    const frozenCap = freezes(build) ? frozenCapOf(wanted, goal) : undefined
    return [[build.id, { entry, autoCap, frozenCap }] as const]
  })
  const entries = battleOf(character, weapon, [])?.entries ?? []
  return { entries: entries.map(({ title }) => title), builds: Object.fromEntries(builds) }
}
