// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Gearing every character of an account at once: they pick their pieces one after another, so
 * a piece goes to the first character that picks it. Takes a second or more for a full account and
 * loads miao-plugin's entries, so only the gear worker imports it.
 */

import { battleOf } from "./damage"
import { buildNeed, buildsOf, CURRENT, type GearData, goalOf } from "./gear"
import { gearFor, suggestGear } from "./gearSearch"
import {
  gearable,
  lineUp,
  type MemberGear,
  type Source,
  scoredPieces,
  type Team,
  type TeamOptions,
} from "./gearTeam"
import type { Artifact } from "./good"

/** The characters of `lineUp`, each with its best pieces of those still there. */
export function teamGear(account: Source, gear: GearData, options: TeamOptions): Team {
  const { members: listed, bench } = lineUp(account, gear, options)
  const taken = new Set<Artifact>()
  const givenTo = new Map<Artifact, string>()
  const give = (pieces: readonly Artifact[], key: string) => {
    for (const artifact of pieces) {
      taken.add(artifact)
      givenTo.set(artifact, key)
    }
  }
  for (const { character, worn, kept } of listed) if (kept) give(worn, character.key)
  const members = listed.flatMap((each): MemberGear[] => {
    const { character, wielder, weapon, worn, weights, kept, scored } = each
    const { key } = character
    const others = kept
      ? []
      : account.artifacts.filter(
          artifact =>
            artifact.location !== wielder &&
            !taken.has(artifact) &&
            (options.fromOthers || artifact.location === ""),
        )
    const pool = [...worn.filter(artifact => kept || !taken.has(artifact)), ...others]
    const wanted = { ...bearerOf(account, each, options.expected), pool }
    const picked = Object.hasOwn(gear.picked, key) ? gear.picked[key] : undefined
    const geared = gearFor(wanted, buildsOf(gear, key), kept ? CURRENT : picked)
    if (!geared) return []
    // Not to be put on with the rest, so what is worn stays with the character, for no one to take.
    if (!kept) give(geared.unadvised ? worn : (geared.picks ?? []), key)
    const picks =
      geared.picks && scoredPieces(character, weapon, geared.picks, weights, options.expected)
    return [{ ...geared, character, kept, worn: scored, picks }]
  })
  return { members, bench, givenTo }
}

type Each = ReturnType<typeof gearable>[number]

function bearerOf(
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
    const goal = goalOf(characterKey, build)
    const found = suggestGear(wanted, buildNeed(build), goal, true)
    const reading = found?.closest ?? found?.next ?? found?.now
    if (!reading) return []
    const { entry, autoCap } = reading
    return [[build.id, { entry, autoCap }] as const]
  })
  const entries = battleOf(character, weapon, [])?.entries ?? []
  return { entries: entries.map(({ title }) => title), builds: Object.fromEntries(builds) }
}
