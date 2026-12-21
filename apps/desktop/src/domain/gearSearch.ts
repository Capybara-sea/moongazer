// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The pieces of an account a character does best with under a build. */

import { pieceScorer } from "./artifactMark"
import { expectedScore } from "./artifactValue"
import {
  ANY,
  BY_WEIGHTS,
  buildNeed,
  CURRENT,
  type GearBuild,
  type GearGoal,
  type GearNeed,
  goalOf,
  NO_NEED,
  wearsSets,
  wornNeed,
} from "./gear"
import {
  type Bearer,
  better,
  covers,
  type Judge,
  judgeOf,
  LENGTH,
  plus,
  RECHARGE,
  type Reading,
  readPieces,
  SCORE,
  type Sets,
  type Sum,
  slopes,
} from "./gearJudge"
import { type Artifact, SLOTS } from "./good"

/** What the search asks of a judge. */
type Scale = Pick<Judge, "sumOf" | "start" | "value" | "short">

/** The pieces kept for each slot once the slopes say which look the best. */
const WIDTH = 8
/** How much a unit of Energy Recharge short of the floor counts for, against the best roll. */
const EAGERNESS = [0, 1, 3, 1000]

type Item = { artifact?: Artifact; sum: Sum }
/** A slot left empty, when there is no piece for it. */
const EMPTY: Item = { sum: new Float64Array(LENGTH) }

type Found = Pick<Reading, "short" | "value" | "score"> & { pieces: Artifact[] }

/**
 * The pieces that do best of all that meet the need, one a slot, in slot order; none when the
 * pieces cannot meet it. A slot with no piece at all stays empty. The pieces in `held` may stay
 * whatever their main stat.
 */
export function bestGear(
  judge: Scale,
  pieces: readonly Artifact[],
  need: GearNeed,
  held: readonly Artifact[] = [],
): Artifact[] | undefined {
  const slots = SLOTS.map(slot => {
    const all = pieces.filter(artifact => artifact.slotKey === slot)
    const mains = need.mains[slot] ?? []
    const fitting = all.filter(artifact => mains.includes(artifact.mainStatKey))
    const allowed =
      fitting.length > 0 ? all.filter(a => fitting.includes(a) || held.includes(a)) : all
    return allowed.map(artifact => ({ artifact, sum: judge.sumOf(artifact) }))
  })
  const anySet = slots.map(items => (items.length > 0 ? front(items) : [EMPTY]))
  const ofSet = need.sets.map(({ key }) =>
    slots.map(items => front(items.filter(({ artifact }) => artifact.setKey === key))),
  )
  // What the free slots add to other sets is left out here; the pieces found are read with it.
  const sets: Sets = need.sets.map(({ key, count }) => [key, count])
  const start = judge.start(sets)
  let top: Found | undefined
  for (const pattern of patterns(need.sets.map(set => set.count))) {
    const lists = pattern.map((set, slot) => (set < 0 ? anySet : ofSet[set])?.[slot] ?? [])
    if (lists.some(list => list.length === 0)) continue
    const found = climb(judge, lists, start, sets)
    if (!top || better(found, top)) top = found
  }
  return top?.pieces
}

/** Every way to give each slot a set by its place among those needed, -1 for a free slot. */
function patterns(counts: readonly number[]): number[][] {
  const all: number[][] = []
  const walk = (pattern: number[], left: readonly number[]) => {
    const slots = SLOTS.length - pattern.length
    const missing = left.reduce((sum, count) => sum + count, 0)
    if (missing > slots) return
    if (slots === 0) {
      all.push(pattern)
      return
    }
    for (const [set, count] of left.entries()) {
      if (count > 0) walk([...pattern, set], left.with(set, count - 1))
    }
    walk([...pattern, -1], left)
  }
  walk([], counts)
  return all
}

const size = (sum: Sum) => sum.reduce((total, value) => total + value, 0)

/** The pieces no other piece is at least as good as in everything; of equal ones the first. */
function front<T extends Item>(items: readonly T[]): T[] {
  const kept: T[] = []
  const sized = items.map(item => ({ item, size: size(item.sum) }))
  for (const { item } of sized.sort((a, b) => b.size - a.size)) {
    if (!kept.some(each => covers(each.sum, item.sum))) kept.push(item)
  }
  return kept
}

type Rate = Pick<Reading, "short" | "value" | "score">
type State = { items: Item[]; at: Rate }

/**
 * The best pick of one item from each list: a first guess by what each stat is worth around it,
 * then one or two items changed at a time for as long as that helps, among those that look the
 * best from there. Against plain enumeration it misses the best about once in a thousand, by a
 * percent or two.
 */
function climb(judge: Scale, lists: readonly Item[][], start: Sum, sets: Sets): Found {
  const add = (items: readonly (Item | undefined)[]) =>
    items.reduce((sum, item) => (item ? plus(sum, item.sum) : sum), start)
  const rate = (sum: Sum): Rate => ({
    short: judge.short(sum),
    value: judge.value(sum, sets),
    score: sum[SCORE] ?? 0,
  })
  /** The best few of each list by what their stats are worth around these items. */
  const ranked = (items: readonly Item[], eagerness: number) => {
    const { slope, best } = slopes(judge, add(items), sets)
    const worth = ({ sum }: Item) => {
      let total = eagerness * best * (sum[RECHARGE] ?? 0)
      for (let i = 0; i < LENGTH; i++) total += (slope[i] ?? 0) * (sum[i] ?? 0)
      return total
    }
    return lists.map(list =>
      list
        .map(item => ({ item, worth: worth(item) }))
        .sort((a, b) => b.worth - a.worth)
        .slice(0, WIDTH)
        .map(({ item }) => item),
    )
  }
  const guess = (eagerness: number): State => {
    let items = lists.map(list => list[0] ?? EMPTY)
    let at = rate(add(items))
    for (let round = 0; round < 4; round++) {
      const next = ranked(items, eagerness).map(list => list[0] ?? EMPTY)
      const nextAt = rate(add(next))
      if (round > 0 && !better(nextAt, at)) break
      items = next
      at = nextAt
    }
    return { items, at }
  }
  /** The best change of one or two items; the same state when none helps. */
  const step = (state: State, near: readonly Item[][]): State => {
    const { items } = state
    let best = state
    for (let i = 0; i < items.length; i++) {
      for (let j = i; j < items.length; j++) {
        const rest = add(items.map((item, k) => (k === i || k === j ? undefined : item)))
        for (const first of near[i] ?? []) {
          const partly = plus(rest, first.sum)
          for (const second of i === j ? [undefined] : (near[j] ?? [])) {
            const at = rate(second ? plus(partly, second.sum) : partly)
            if (!better(at, best.at)) continue
            const changed = items.with(i, first)
            best = { items: second ? changed.with(j, second) : changed, at }
          }
        }
      }
    }
    return best
  }
  let top: State | undefined
  for (const eagerness of judge.short(start) > 0 ? EAGERNESS : [0]) {
    let state = guess(eagerness)
    const near = ranked(state.items, eagerness)
    for (let next = step(state, near); next !== state; next = step(state, near)) state = next
    if (!top || better(state.at, top.at)) top = state
  }
  const { items, at } = top ?? { items: [], at: { short: 0, value: 0, score: 0 } }
  return { pieces: items.flatMap(({ artifact }) => artifact ?? []), ...at }
}

export type Wanted = Bearer & {
  /** The pieces that may be picked, those of the worn ones among them first. */
  pool: readonly Artifact[]
}
export type Suggestion = {
  /** How the character does with what it wears. */
  now: Reading
  /** The pieces suggested, in slot order; none when the pieces cannot meet the need. */
  picks?: Artifact[]
  /** How it would do with those. */
  next?: Reading
}

/**
 * The best pieces for a character under a need; none for a character that has no score. What is worn
 * stays unless others do better, when it meets the need itself. With `lenient` it does so whatever
 * its main stats: the need was not the player's choice.
 */
export function suggestGear(
  wanted: Wanted,
  need: GearNeed,
  goal: GearGoal,
  lenient = false,
): Suggestion | undefined {
  const { worn, pool } = wanted
  const judge = judgeOf(wanted, goal)
  if (!judge) return undefined
  const now = readPieces(judge, worn)
  const held = lenient ? worn : []
  // A set short of pieces with the main stats asked for is completed with others.
  let asked = need
  let picks = bestGear(judge, pool, need, held)
  if (!picks) {
    asked = { sets: need.sets, mains: {} }
    picks = bestGear(judge, pool, asked, held)
  }
  /** As the page shows the scores: those of pieces as the character wears them. */
  const shown = (reading: Reading, pieces: readonly Artifact[]): Reading => {
    const scorer = pieceScorer(wanted.character, wanted.weapon, pieces, wanted.weights)
    const score = (piece: Artifact) =>
      wanted.expected && scorer ? expectedScore(scorer, piece) : (scorer?.score(piece) ?? 0)
    return { ...reading, score: pieces.reduce((sum, piece) => sum + score(piece), 0) }
  }
  if (!picks) return { now: shown(now, worn) }
  const next = readPieces(judge, picks)
  const free = worn.every(artifact => pool.includes(artifact))
  if (free && meets(worn, asked, pool, held) && !better(next, now)) {
    return { now: shown(now, worn), picks: inSlotOrder(worn), next: shown(now, worn) }
  }
  return { now: shown(now, worn), picks, next: shown(next, picks) }
}

/** Whether what is worn meets a need as bestGear reads it, among the pieces to pick from. */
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

const inSlotOrder = (pieces: readonly Artifact[]) =>
  SLOTS.flatMap(slot => pieces.filter(artifact => artifact.slotKey === slot))

export type Geared = Suggestion & {
  /** What the pieces were picked by: a build's id, CURRENT or ANY. */
  by: string
  /** Whether the pieces cannot make up the build, so they were picked by ANY, or CURRENT kept. */
  short: boolean
  /** The least Energy Recharge the pieces were picked for. */
  erFloor?: number
  /** What was let go of, as the character would do worse by it and the player had not asked for it. */
  eased?: Eased
}
export type Eased = {
  /** The default build's sets: the ones worn stay. */
  sets?: boolean
  /** The default's least Energy Recharge: what is worn has to be matched, no more. */
  erFloor?: number
}

/** Whether the pieces suggested show a lower number than those worn. */
function lowers({ now, next }: Suggestion) {
  if (!next) return false
  if (next.kind === BY_WEIGHTS) return next.score < now.score - 1e-6
  return next.value < now.value * (1 - 1e-9)
}

/**
 * The best pieces for a character by the build picked for it, its first when none is. A build is a
 * way to play and its sets are part of it: a build the player picked has them asked for even where
 * the entry loses by them, since what a set gives the party does not show in it. Pieces that cannot
 * make the build up are picked from any set, by the same goal, so a character whose pieces others
 * took is not left without; but where only stat weights judge them, which cannot see what the sets
 * worn give, what is worn stays, while no one has taken it, and only empty slots are filled. CURRENT
 * and ANY go by the first build's goal.
 *
 * What the player did not ask for never makes a character do worse: the default build's sets, or
 * the default Energy Recharge, are let go of where they would.
 */
export function gearFor(
  wanted: Wanted,
  builds: readonly GearBuild[],
  picked: string | undefined,
): Geared | undefined {
  const { worn, pool } = wanted
  const own = builds.find(each => each.id === picked)
  const build = own ?? builds[0]
  const goal = goalOf(wanted.character.key, build)
  const free = worn.length > 0 && worn.every(each => pool.includes(each))
  const by = (id: string, need: GearNeed, erFloor = goal.erFloor, lenient = false) => {
    const found = suggestGear(wanted, need, { ...goal, erFloor }, lenient)
    return found && { ...found, by: id, short: false, erFloor }
  }
  const asked = (erFloor = goal.erFloor): Geared | undefined => {
    if (picked === ANY || (!build && picked !== CURRENT)) return by(ANY, NO_NEED, erFloor)
    const found =
      picked === CURRENT || !build
        ? by(CURRENT, wornNeed(worn), erFloor)
        : by(build.id, buildNeed(build), erFloor, !own)
    if (!found || found.picks) return found
    if (found.now.kind === BY_WEIGHTS && free) {
      const empty = pool.filter(each => !worn.some(piece => piece.slotKey === each.slotKey))
      const kept = suggestGear({ ...wanted, pool: [...worn, ...empty] }, NO_NEED, goal)
      return kept && { ...kept, by: CURRENT, short: true, erFloor }
    }
    const any = by(ANY, NO_NEED, erFloor)
    return any && { ...any, short: true }
  }
  const first = asked()
  // Without the pieces worn there is nothing to stay with.
  if (!first || !free || !lowers(first)) return first
  const setsPicked = own !== undefined || picked === CURRENT || picked === ANY
  const current = (erFloor?: number) => by(CURRENT, wornNeed(worn), erFloor)
  if (!setsPicked) {
    const kept = current()
    // With an Energy Recharge the player entered, what it costs is asked for.
    if (kept && (build?.erFloor !== undefined || !lowers(kept))) {
      return { ...kept, eased: { sets: true } }
    }
  }
  if (build?.erFloor === undefined && first.now.short > 0) {
    const floor = first.now.recharge
    const eased = { erFloor: goal.erFloor }
    const same = asked(floor)
    // Sets the player picked may still cost something; the rest is not worth it.
    if (same && (setsPicked || !lowers(same))) return { ...same, eased }
    const kept = current(floor)
    if (kept && !lowers(kept)) return { ...kept, eased: { ...eased, sets: true } }
  }
  if (setsPicked) return first
  return {
    ...first,
    by: CURRENT,
    short: false,
    picks: inSlotOrder(worn),
    next: first.now,
    eased: { sets: true },
  }
}
