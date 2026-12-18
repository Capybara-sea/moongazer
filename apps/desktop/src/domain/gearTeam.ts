// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * Gearing every character of an account at once: they pick their pieces one after another, so
 * a piece goes to the first character that picks it.
 */

import type { Account } from "./account"
import { pieceScorer } from "./artifactMark"
import { expectedScore } from "./artifactValue"
import { wielderKey } from "./builds"
import { buildsOf, CURRENT, type GearData, weightsOf } from "./gear"
import { type Geared, type GearPick, gearFor, total } from "./gearSearch"
import { pickOrder } from "./gearTiers"
import { type Artifact, type Character, SLOTS, type SlotKey, type Weapon } from "./good"

export type TeamOptions = {
  /** Whether a character may take pieces worn by those that pick after it. */
  fromOthers: boolean
  /** Whether a piece below its highest level counts by the average of what levelling gives. */
  expected: boolean
}

export type MemberGear = Geared & {
  character: Character
  /** Whether the character keeps its pieces: nothing is suggested, and no one takes them. */
  kept: boolean
}

export type Team = {
  /** The characters geared, from the first to pick. */
  members: MemberGear[]
  /** The characters with a score that wear nothing and are in no tier. */
  bench: Character[]
  /** The character each piece picked goes to. */
  givenTo: Map<Artifact, string>
}

type Source = Pick<Account, "characters" | "weapons" | "artifacts">

/** The characters that can be geared, each with what it wears. */
export function gearable(account: Source, gear: Pick<GearData, "weights">) {
  const weaponOf = new Map<string, Weapon>()
  for (const weapon of account.weapons) {
    if (weapon.location && !weaponOf.has(weapon.location)) weaponOf.set(weapon.location, weapon)
  }
  const wornBy = new Map<string, Artifact[]>()
  for (const artifact of account.artifacts) {
    if (!artifact.location) continue
    wornBy.set(artifact.location, [...(wornBy.get(artifact.location) ?? []), artifact])
  }
  const seen = new Set<string>()
  return account.characters.flatMap(character => {
    const wielder = wielderKey(character.key)
    // Every Traveler wears the same pieces: the first one stands for them all.
    if (seen.has(wielder)) return []
    seen.add(wielder)
    const weapon = weaponOf.get(wielder)
    const worn = wornBy.get(wielder) ?? []
    const weights = weightsOf(gear, character.key)
    const scorer = pieceScorer(character, weapon, worn, weights)
    return scorer ? [{ character, wielder, weapon, worn, weights, scorer }] : []
  })
}

/**
 * The characters that wear a piece, with those ranked in a tier, each with its best pieces.
 * The ranked characters pick first; the rest follow by what their pieces score now, the highest
 * first, as the characters a player has built the most.
 */
export function teamGear(account: Source, gear: GearData, options: TeamOptions): Team {
  const order = pickOrder(gear.tiers)
  const bench: Character[] = []
  const listed = gearable(account, gear).flatMap(each => {
    const { character, worn, scorer } = each
    const rank = order.indexOf(character.key)
    if (worn.length === 0 && rank < 0) {
      bench.push(character)
      return []
    }
    const score = (artifact: Artifact) =>
      options.expected ? expectedScore(scorer, artifact) : scorer.score(artifact)
    const now = worn.reduce((sum, artifact) => sum + score(artifact), 0)
    return [{ ...each, rank, now }]
  })
  listed.sort(
    (a, b) =>
      (a.rank < 0 ? Number.POSITIVE_INFINITY : a.rank) -
        (b.rank < 0 ? Number.POSITIVE_INFINITY : b.rank) ||
      b.now - a.now ||
      b.character.level - a.character.level,
  )
  const taken = new Set<Artifact>()
  const givenTo = new Map<Artifact, string>()
  for (const { character, worn } of listed) {
    if (!gear.kept.includes(character.key)) continue
    for (const artifact of worn) {
      taken.add(artifact)
      givenTo.set(artifact, character.key)
    }
  }
  const members = listed.flatMap(({ character, wielder, weapon, worn, weights }) => {
    const { key } = character
    const kept = gear.kept.includes(key)
    const others = kept
      ? []
      : account.artifacts.filter(
          artifact =>
            artifact.location !== wielder &&
            !taken.has(artifact) &&
            (options.fromOthers || artifact.location === ""),
        )
    const pool = [...worn.filter(artifact => kept || !taken.has(artifact)), ...others]
    const wanted = { character, weapon, weights, worn, pool, expected: options.expected }
    const picked = Object.hasOwn(gear.picked, key) ? gear.picked[key] : undefined
    const geared = gearFor(wanted, buildsOf(gear, key), kept ? CURRENT : picked)
    if (!geared) return []
    for (const { artifact } of geared.picks ?? []) {
      taken.add(artifact)
      givenTo.set(artifact, key)
    }
    return [{ ...geared, character, kept }]
  })
  return { members, bench, givenTo }
}

/** What the pieces suggested for a character add to the score of those it wears. */
export function gain({ worn, picks }: Pick<MemberGear, "worn" | "picks">) {
  return picks ? total(picks) - total(worn) : 0
}

/**
 * The slots whose piece would change: another to put on, or one that goes to a character
 * picking earlier with none to take its place.
 */
export function swaps({ worn, picks }: Pick<MemberGear, "worn" | "picks">) {
  if (!picks) return []
  const at = (list: readonly GearPick[], slot: SlotKey) =>
    list.find(pick => pick.artifact.slotKey === slot)?.artifact
  return SLOTS.filter(slot => at(worn, slot) !== at(picks, slot))
}
