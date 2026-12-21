// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * How well a character does with a set of artifacts under a goal. Pieces are added up as lists of
 * stats, since the search compares a great many sets of them.
 */

import { type PieceScorer, pieceScorer } from "./artifactMark"
import type { Weights } from "./artifactMarkCharacters"
import { averagePiece, expectedScore } from "./artifactValue"
import { elementOf, mainStatValue } from "./builds"
import { type Battle, battleOf, type Entry, type EntryKind, entryNamed, type Panel } from "./damage"
import { builds as data } from "./gameBuilds"
import { BY_WEIGHTS, type GearGoal } from "./gear"
import type { Artifact, Character, Weapon } from "./good"
import { exactSubstats } from "./rolls"
import { characterStats, type Gains } from "./stats"

const PANEL_STATS = [
  "hp_",
  "hp",
  "atk_",
  "atk",
  "def_",
  "def",
  "eleMas",
  "critRate_",
  "critDMG_",
  "enerRech_",
  "heal_",
  "elemental",
  "physical_dmg_",
] as const
type PanelStat = (typeof PANEL_STATS)[number]
const AT = Object.fromEntries(PANEL_STATS.map((stat, i) => [stat, i])) as Record<PanelStat, number>
export const RECHARGE = AT.enerRech_
/** After the panel's: the artifact score, and for BY_WEIGHTS the points, those of CRIT Rate and of ER. */
export const SCORE = PANEL_STATS.length
const POINTS = SCORE + 1
const CRIT_POINTS = SCORE + 2
const ER_POINTS = SCORE + 3
export const LENGTH = SCORE + 4
/** What pieces add up to, by the places above. */
export type Sum = Float64Array
/** About one roll of each stat: how far a stat is moved to see what it is worth. */
const ROLLS = [5, 254, 5, 16.5, 6.2, 20, 20, 3.3, 6.6, 5.5, 3.8, 5, 6.2]

const setBonuses: Record<string, Record<string, number>> = data.setBonuses

/** The sets worn with how many pieces of each, those that count: 2 or 4. */
export type Sets = readonly (readonly [setKey: string, count: number])[]

/** How a set of pieces does. */
export type Reading = {
  /** The entry's number; the points for BY_WEIGHTS. */
  value: number
  /** The Energy Recharge missing to the goal's floor. */
  short: number
  /** The artifact scores added up. */
  score: number
  recharge: number
  critDamage: number
  /** The CRIT Rate in battle, uncapped; none for an entry that cannot crit. */
  critRate?: number
  /** How much of it does not count: past 100, or past the goal's cap. */
  overflow: number
  /** The CRIT Rate on the panel that battle fills up to 100. */
  autoCap?: number
  /** What the number is: an entry's kind, or that it is points. */
  kind: EntryKind | typeof BY_WEIGHTS
  /** What the entry is called with these pieces; none for points. */
  title?: string
  /** The entry as the character's entries list it, or BY_WEIGHTS. */
  entry: string
}

export type Judge = {
  scorer: PieceScorer
  /** What a piece adds; the same list for the same piece. */
  sumOf: (artifact: Artifact) => Sum
  /** What the character has without artifacts, with these sets' bonuses to the panel. */
  start: (sets: Sets) => Sum
  /** Reads a sum of pieces that starts from these sets'. */
  read: (sum: Sum, sets: Sets) => Reading
  /** As `read`, but only the number, for the search. */
  value: (sum: Sum, sets: Sets) => number
  /** The Energy Recharge missing with this sum. */
  short: (sum: Sum) => number
}

export type Bearer = {
  character: Character
  weapon: Weapon | undefined
  /** The player's own weights, if any. */
  weights?: Weights
  /** The pieces the character wears. */
  worn: readonly Artifact[]
  /** Whether a piece below its highest level counts as levelling leaves it on average. */
  expected: boolean
  /** What quests gave the Traveler. */
  gains?: Gains
}

/**
 * What a goal goes by for a character: the title of an entry it has, or BY_WEIGHTS. An entry that
 * is not there gives way to the default build's, and that to miao-plugin's own.
 */
function entryFor(battle: Battle | undefined, goal: GearGoal) {
  for (const title of [goal.entry, goal.fallback]) {
    if (title === BY_WEIGHTS) return BY_WEIGHTS
    const entry = battle && title !== undefined && entryNamed(battle.entries, title)
    if (entry) return entry.title
  }
  return battle?.usual?.title ?? BY_WEIGHTS
}

/** Judges pieces for a character; none for one the bundled data has no numbers for. */
export function judgeOf(bearer: Bearer, goal: GearGoal): Judge | undefined {
  const { character, weapon, worn, weights, expected, gains } = bearer
  const scorer = pieceScorer(character, weapon, worn, weights)
  const bare = characterStats(character, weapon, [], gains)
  if (!scorer || !bare) return undefined
  const element = elementOf(character.key)
  const placeOf = (key: string) =>
    element && key === `${element}_dmg_` ? AT.elemental : AT[key as PanelStat]
  const wanted = entryFor(battleOf(character, weapon, []), goal)
  const plain = wanted === BY_WEIGHTS
  const own = weights ?? goal.weights
  const points = (own ? pieceScorer(character, weapon, worn, own) : scorer) ?? scorer

  const sums = new Map<Artifact, Sum>()
  const sumOf = (artifact: Artifact) => {
    const known = sums.get(artifact)
    if (known) return known
    const piece = expected ? averagePiece(artifact) : artifact
    const sum = new Float64Array(LENGTH)
    const add = (key: string, value: number, share: number) => {
      const at = placeOf(key)
      if (at !== undefined) sum[at] = (sum[at] ?? 0) + value
      const worth = points.points(key) * value * share
      sum[POINTS] = (sum[POINTS] ?? 0) + worth
      if (at === AT.critRate_) sum[CRIT_POINTS] = (sum[CRIT_POINTS] ?? 0) + worth
      if (at === AT.enerRech_) sum[ER_POINTS] = (sum[ER_POINTS] ?? 0) + worth
    }
    // A main stat counts a quarter, as in the artifact score.
    add(piece.mainStatKey, mainStatValue(piece.rarity, piece.mainStatKey, piece.level) ?? 0, 0.25)
    const substats = piece === artifact ? exactSubstats(artifact) : piece.substats
    for (const { key, value } of substats) add(key, value, 1)
    sum[SCORE] = expected ? expectedScore(scorer, artifact) : scorer.score(artifact)
    sums.set(artifact, sum)
    return sum
  }

  const percent = ({ base, total }: { base: number; total: number }) =>
    base > 0 ? (total / base - 1) * 100 : 0
  const [hp, atk, def] = [percent(bare.hp), percent(bare.atk), percent(bare.def)]
  const start = (sets: Sets) => {
    const sum = new Float64Array(LENGTH)
    const set = (stat: PanelStat, value: number) => {
      sum[AT[stat]] = value
    }
    set("hp_", hp)
    set("atk_", atk)
    set("def_", def)
    set("eleMas", bare.eleMas)
    set("critRate_", bare.critRate_)
    set("critDMG_", bare.critDMG_)
    set("enerRech_", bare.enerRech_)
    set("heal_", bare.heal_)
    set("elemental", element ? bare[`${element}_dmg_`] : 0)
    set("physical_dmg_", bare.physical_dmg_)
    for (const [setKey, count] of sets) {
      if (count < 2 || !Object.hasOwn(setBonuses, setKey)) continue
      for (const [key, value] of Object.entries(setBonuses[setKey] ?? {})) {
        const at = placeOf(key)
        if (at !== undefined) sum[at] = (sum[at] ?? 0) + value
      }
    }
    return sum
  }
  const get = (sum: Sum, at: number) => sum[at] ?? 0
  const panelOf = (sum: Sum, critCap?: number): Panel => {
    const base = (key: "hp" | "atk" | "def") => {
      const { base } = bare[key]
      const percent = get(sum, AT[`${key}_`])
      return { base, percent, total: base * (1 + percent / 100) + get(sum, AT[key]) }
    }
    const critRate = get(sum, AT.critRate_)
    return {
      hp: base("hp"),
      atk: base("atk"),
      def: base("def"),
      mastery: get(sum, AT.eleMas),
      recharge: get(sum, AT.enerRech_),
      critRate: critCap === undefined ? critRate : Math.min(critRate, critCap),
      critDamage: get(sum, AT.critDMG_),
      heal: get(sum, AT.heal_),
      dmg: get(sum, AT.elemental),
      physical: get(sum, AT.physical_dmg_),
    }
  }

  const battles = new Map<string, { battle: Battle; entry: Entry | undefined } | undefined>()
  const battleWith = (sets: Sets) => {
    const id = sets.map(([key, count]) => `${key}${count >= 4 ? 4 : 2}`).join()
    if (battles.has(id)) return battles.get(id)
    const battle = battleOf(character, weapon, sets)
    const entry = battle && (entryNamed(battle.entries, wanted) ?? battle.usual)
    const found = battle && { battle, entry }
    battles.set(id, found)
    return found
  }
  const { critCap, erFloor = 0 } = goal
  const short = (sum: Sum) => Math.max(0, erFloor - get(sum, AT.enerRech_))
  /** The panel's CRIT Rate that does not count, `extra` being what battle adds. */
  const wasted = (rate: number, extra: number) =>
    Math.max(0, critCap === undefined ? rate + extra - 100 : rate - critCap)
  /** The points, without the share of CRIT Rate and Energy Recharge past what counts. */
  const weigh = (sum: Sum, over: number) => {
    const given = get(sum, AT.critRate_) - bare.critRate_
    const spare = erFloor > 0 ? get(sum, AT.enerRech_) - erFloor : 0
    const recharge = get(sum, AT.enerRech_) - bare.enerRech_
    const lost = (part: number, of: number) => (of > 0 ? Math.min(Math.max(part, 0) / of, 1) : 0)
    return (
      get(sum, POINTS) -
      get(sum, CRIT_POINTS) * lost(over, given) -
      get(sum, ER_POINTS) * lost(spare, recharge)
    )
  }
  /** What battle adds to CRIT Rate for a goal without an entry; the same for any panel, nearly. */
  const extraRate = (sum: Sum, sets: Sets) => {
    const panel = panelOf(sum)
    return (battleWith(sets)?.battle.critRate(panel) ?? panel.critRate) - panel.critRate
  }
  const extras = new Map<Sets, number>()
  const value = (sum: Sum, sets: Sets) => {
    if (plain) {
      const extra = extras.get(sets) ?? extraRate(sum, sets)
      extras.set(sets, extra)
      return weigh(sum, wasted(get(sum, AT.critRate_), extra))
    }
    const fight = battleWith(sets)
    if (!fight?.entry) return 0
    const { value } = fight.battle.outcome(fight.entry, panelOf(sum, critCap))
    return Number.isNaN(value) ? 0 : value
  }
  const read = (sum: Sum, sets: Sets): Reading => {
    const rate = get(sum, AT.critRate_)
    const shared = {
      short: short(sum),
      score: get(sum, SCORE),
      recharge: get(sum, AT.enerRech_),
      critDamage: get(sum, AT.critDMG_),
      entry: wanted,
    }
    if (plain) {
      const extra = extraRate(sum, sets)
      const overflow = wasted(rate, extra)
      return {
        ...shared,
        value: weigh(sum, overflow),
        critRate: rate + extra,
        overflow,
        autoCap: Math.max(0, 100 - extra),
        kind: BY_WEIGHTS,
      }
    }
    const fight = battleWith(sets)
    const panel = panelOf(sum, critCap)
    const outcome = fight?.entry && fight.battle.outcome(fight.entry, panel)
    if (!outcome) return { ...shared, value: 0, overflow: 0, kind: "other" }
    const { critRate, kind, title } = outcome
    const extra = critRate === undefined ? undefined : critRate - panel.critRate
    return {
      ...shared,
      value: value(sum, sets),
      kind,
      title,
      overflow: extra === undefined ? 0 : wasted(rate, extra),
      ...(extra !== undefined && { critRate: rate + extra, autoCap: Math.max(0, 100 - extra) }),
    }
  }
  return { scorer, sumOf, start, read, value, short }
}

/**
 * What each stat adds to the number around a sum, for one unit of it; `best` is what a unit of
 * Energy Recharge would add if a roll of it were worth the best other roll.
 */
export function slopes(judge: Pick<Judge, "value">, sum: Sum, sets: Sets) {
  const now = judge.value(sum, sets)
  const slope = new Float64Array(LENGTH)
  for (const [at, roll] of ROLLS.entries()) {
    const more = Float64Array.from(sum)
    more[at] = (more[at] ?? 0) + roll
    slope[at] = (judge.value(more, sets) - now) / roll
  }
  // The points stand for themselves; the artifact score only decides between equals.
  const more = Float64Array.from(sum)
  more[POINTS] = (more[POINTS] ?? 0) + 1
  slope[POINTS] = judge.value(more, sets) - now
  slope[SCORE] = Math.abs(now) * 1e-7 + 1e-9
  const best = Math.max(...ROLLS.map((roll, at) => (slope[at] ?? 0) * roll), slope[POINTS] ?? 0)
  return { slope, best: best / (ROLLS[RECHARGE] ?? 1) }
}

export function plus(a: Sum, b: Sum): Sum {
  const sum = new Float64Array(LENGTH)
  for (let i = 0; i < LENGTH; i++) sum[i] = (a[i] ?? 0) + (b[i] ?? 0)
  return sum
}

/** Whether the first is no worse in anything than the second. */
export function covers(a: Sum, b: Sum) {
  for (let i = 0; i < LENGTH; i++) if ((a[i] ?? 0) < (b[i] ?? 0)) return false
  return true
}

/** The sets the pieces give effects of. */
export function setsOf(pieces: readonly Artifact[]): Sets {
  const counts = new Map<string, number>()
  for (const { setKey } of pieces) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  return [...counts]
    .flatMap(([key, count]) => (count >= 2 ? [[key, count >= 4 ? 4 : 2] as const] : []))
    .sort(([a], [b]) => (a < b ? -1 : 1))
}

/** How pieces do with the sets they make. */
export function readPieces(judge: Judge, pieces: readonly Artifact[]): Reading {
  const sets = setsOf(pieces)
  return judge.read(
    pieces.reduce((sum, piece) => plus(sum, judge.sumOf(piece)), judge.start(sets)),
    sets,
  )
}

/** A difference this small in numbers this large is rounding. */
const SAME = 1e-9

/** Whether the first does better: closer to the Energy Recharge asked for, else more, else a higher score. */
export function better(
  a: Pick<Reading, "short" | "value" | "score">,
  b: Pick<Reading, "short" | "value" | "score">,
) {
  if (Math.abs(a.short - b.short) > 1e-6) return a.short < b.short
  if (Math.abs(a.value - b.value) > SAME * Math.max(Math.abs(a.value), Math.abs(b.value))) {
    return a.value > b.value
  }
  return a.score > b.score + 1e-6
}
