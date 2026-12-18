// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The pieces of an account that score the highest for a character under a build. */

import { pieceScorer } from "./artifactMark"
import type { Weights } from "./artifactMarkCharacters"
import { expectedScore } from "./artifactValue"
import {
  ANY,
  buildNeed,
  CURRENT,
  type GearBuild,
  type GearNeed,
  NO_NEED,
  wearsSets,
  wornNeed,
} from "./gear"
import { type Artifact, type Character, SLOTS, type Weapon } from "./good"

export type GearPick = { artifact: Artifact; score: number }

/**
 * The pieces with the highest scores in all that meet the need, one a slot at most, in slot
 * order; none when the pieces cannot meet it. Among pieces that score the same, the one that
 * comes first is kept. The pieces in `held` may stay whatever their main stat.
 */
export function bestGear(
  pieces: readonly Artifact[],
  need: GearNeed,
  scoreOf: (artifact: Artifact) => number,
  held: readonly Artifact[] = [],
): GearPick[] | undefined {
  // For each slot, the best piece of any set, then the best of each set needed.
  const choices = SLOTS.map(slot => {
    const ofSlot = pieces.filter(artifact => artifact.slotKey === slot)
    const mains = need.mains[slot] ?? []
    const fitting = ofSlot.filter(artifact => mains.includes(artifact.mainStatKey))
    const allowed =
      fitting.length > 0 ? ofSlot.filter(a => fitting.includes(a) || held.includes(a)) : ofSlot
    const best: (GearPick | undefined)[] = [undefined, ...need.sets.map(() => undefined)]
    for (const artifact of allowed) {
      const score = scoreOf(artifact)
      const of = need.sets.findIndex(set => set.key === artifact.setKey) + 1
      for (const index of of > 0 ? [0, of] : [0]) {
        if (score > (best[index]?.score ?? Number.NEGATIVE_INFINITY)) {
          best[index] = { artifact, score }
        }
      }
    }
    return best
  })
  let top: { total: number; picks: GearPick[] } | undefined
  const counts = need.sets.map(() => 0)
  const picks: GearPick[] = []
  const walk = (slot: number, total: number) => {
    const choice = choices[slot]
    if (!choice) {
      const met = need.sets.every((set, index) => (counts[index] ?? 0) >= set.count)
      if (met && total > (top?.total ?? Number.NEGATIVE_INFINITY))
        top = { total, picks: [...picks] }
      return
    }
    // A slot with no piece stays empty.
    if (!choice[0]) walk(slot + 1, total)
    for (const [index, pick] of choice.entries()) {
      if (!pick) continue
      // A piece of a needed set as the slot's best of any set counts for its set as well.
      const of =
        index > 0 ? index : need.sets.findIndex(set => set.key === pick.artifact.setKey) + 1
      if (of > 0) counts[of - 1] = (counts[of - 1] ?? 0) + 1
      picks.push(pick)
      walk(slot + 1, total + pick.score)
      picks.pop()
      if (of > 0) counts[of - 1] = (counts[of - 1] ?? 0) - 1
    }
  }
  walk(0, 0)
  return top?.picks
}

export type Suggestion = {
  /** The pieces worn, in slot order, as the character scores them now. */
  worn: GearPick[]
  /**
   * The pieces suggested, in slot order, as the character would score them wearing these: the
   * sets and main stats worn change what some characters value. None when the pieces cannot
   * meet the need.
   */
  picks: GearPick[] | undefined
}

export type Wanted = {
  character: Character
  weapon: Weapon | undefined
  /** The player's own weights, if any. */
  weights?: Weights
  /** The pieces the character wears. */
  worn: readonly Artifact[]
  /** The pieces that may be picked, those of the worn ones among them first. */
  pool: readonly Artifact[]
  /** Whether a piece below its highest level counts by the average of what levelling gives. */
  expected: boolean
}

/**
 * The best pieces for a character under a need; none for a character that has no score. With
 * `lenient`, a piece worn stays in its slot unless another scores higher, whatever main stat the
 * need asks for: the need was not the player's choice.
 */
export function suggestGear(
  wanted: Wanted,
  need: GearNeed,
  lenient = false,
): Suggestion | undefined {
  const { character, weapon, weights, pool, expected } = wanted
  const scored = (worn: readonly Artifact[], pieces: readonly Artifact[]) => {
    const scorer = pieceScorer(character, weapon, worn, weights)
    if (!scorer) return undefined
    // Each need of a character asks for the same scores again.
    const known = new Map<Artifact, number>()
    const scoreOf = (artifact: Artifact) => {
      const score =
        known.get(artifact) ?? (expected ? expectedScore(scorer, artifact) : scorer.score(artifact))
      known.set(artifact, score)
      return score
    }
    const picks = inSlotOrder(pieces).map(artifact => ({ artifact, score: scoreOf(artifact) }))
    return { scoreOf, picks }
  }
  const now = scored(wanted.worn, wanted.worn)
  if (!now) return undefined
  const held = lenient ? wanted.worn : []
  // A set short of pieces with the main stats asked for is completed with others.
  const asked = bestGear(pool, need, now.scoreOf, held) ? need : { sets: need.sets, mains: {} }
  let top: GearPick[] | undefined
  let before: readonly Artifact[] | undefined
  let scoreOf = now.scoreOf
  // The pieces picked change the weights they were picked by, so the search runs again with
  // theirs until the same pieces come out; a few rounds settle it, or the best round is kept.
  for (let round = 0; round < 4; round++) {
    const found = bestGear(pool, asked, scoreOf, held)?.map(pick => pick.artifact)
    if (!found || (found.length === before?.length && found.every(a => before?.includes(a)))) break
    const next = scored(found, found)
    if (!next) break
    if (!top || total(next.picks) > total(top)) top = next.picks
    before = found
    scoreOf = next.scoreOf
  }
  // What is worn stays unless something scores higher, when it is itself an answer.
  const free = wanted.worn.every(artifact => pool.includes(artifact))
  if (top && free && total(now.picks) >= total(top) && meets(wanted.worn, asked, pool, held)) {
    top = now.picks
  }
  return { worn: now.picks, picks: top }
}

/** Whether pieces worn meet a need as bestGear reads it, among the pieces it could pick from. */
function meets(
  worn: readonly Artifact[],
  need: GearNeed,
  pieces: readonly Artifact[],
  held: readonly Artifact[],
) {
  return (
    wearsSets(worn, need) &&
    SLOTS.every(slot => {
      const mains = need.mains[slot] ?? []
      const fits = (artifact: Artifact) =>
        artifact.slotKey === slot && mains.includes(artifact.mainStatKey)
      const piece = worn.find(artifact => artifact.slotKey === slot)
      // An empty slot is no answer while there is a piece to put in it.
      if (!piece) return !pieces.some(artifact => artifact.slotKey === slot)
      return mains.length === 0 || fits(piece) || held.includes(piece) || !pieces.some(fits)
    })
  )
}

export const total = (picks: readonly GearPick[]) =>
  picks.reduce((sum, pick) => sum + pick.score, 0)

function inSlotOrder(pieces: readonly Artifact[]) {
  return SLOTS.flatMap(slot => pieces.filter(artifact => artifact.slotKey === slot))
}

export type Geared = Suggestion & {
  /** What the pieces were picked by: a build's id, CURRENT or ANY. */
  by: string
  /** Whether the build asked for, or every build of the character, could not be met, so its pieces were picked by ANY. */
  short: boolean
}

/**
 * The best pieces for a character by the build picked for it; any pieces when they cannot
 * make it up, so a character whose pieces others took is not left without. With none picked, the build is
 * chosen for it: one the worn pieces already make up; else the sets worn, when they are four of
 * a set or two and two; else the build that scores the highest of those the pieces can meet;
 * else any pieces. Scores cannot weigh one set effect against another, so sets the player wears
 * are kept while the pieces allow.
 */
export function gearFor(
  wanted: Wanted,
  builds: readonly GearBuild[],
  picked: string | undefined,
): Geared | undefined {
  const by = (id: string, need: GearNeed, lenient = false) => {
    const found = suggestGear(wanted, need, lenient)
    return found && { ...found, by: id, short: false }
  }
  const short = () => {
    const any = by(ANY, NO_NEED)
    return any && { ...any, short: true }
  }
  if (picked === ANY) return by(ANY, NO_NEED)
  const build = builds.find(each => each.id === picked)
  if (picked === CURRENT || build) {
    const asked = build ? by(build.id, buildNeed(build)) : by(CURRENT, wornNeed(wanted.worn))
    return asked?.picks ? asked : short()
  }
  const wearing = builds.find(
    each => each.sets.length > 0 && wearsSets(wanted.worn, buildNeed(each)),
  )
  const kept = wornNeed(wanted.worn)
  const first = wearing
    ? by(wearing.id, buildNeed(wearing), true)
    : kept.sets.reduce((sum, set) => sum + set.count, 0) >= 4
      ? by(CURRENT, kept)
      : undefined
  if (first?.picks) return first
  let top: Geared | undefined
  for (const each of builds) {
    const found = by(each.id, buildNeed(each), true)
    if (found?.picks && (!top?.picks || total(found.picks) > total(top.picks))) top = found
  }
  if (top) return top
  return builds.length > 0 || first ? short() : by(ANY, NO_NEED)
}
