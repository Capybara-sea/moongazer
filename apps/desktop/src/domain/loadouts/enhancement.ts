// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { wielderKey } from "@/domain/builds"
import type { Artifact, SlotKey } from "@/domain/good"
import { type Companion, enhancementSet } from "./enhancementSet"
import { type Settings, scoreMain } from "./profiles"
import { forecast, type NextRolls, OFF_SET, pieceScore, setFactor } from "./score"

export { enhancementSet }

export type EnhancementInput = {
  artifacts: Artifact[]
  characters: string[]
  settings: Settings
  borrow: boolean
  kept?: Set<string>
}
export type Projection = {
  current: number
  base: number
  expected: number
  chance: number
  gain: number
  baseline: "worn" | "available" | "none"
  companion?: Companion
  pairedReference?: boolean
}
export type Upgrade = Projection & {
  index: number
  character: string
  slot: SlotKey
  offSet?: boolean
  alternate?: boolean
}

type Context = ReturnType<typeof enhancementSet>
type Benchmark = { score: number; paired: boolean }

function stronger(best: Benchmark | undefined, piece: Artifact, set: Context) {
  const companion = set.companion(piece)
  const score = pieceScore(piece, set.profile.weights) + (companion?.delta ?? 0)
  return best && best.score >= score ? best : { score, paired: !!companion }
}

function project(
  piece: Artifact,
  set: Context,
  worn: number | undefined,
  ready: Benchmark | undefined,
  prepared?: NextRolls,
): Projection | undefined {
  const { weights } = set.profile
  const companion = set.companion(piece)
  // Move the companion's contribution to the other side of the comparison.
  // The distribution stays in the candidate's own unscaled score units.
  const benchmark = Math.max(worn ?? 0, ready?.score ?? 0)
  const base = benchmark - (companion?.delta ?? 0)
  const result = prepared?.find(piece, weights, base) ?? forecast(piece, weights, base)
  if (!result) return
  const current = pieceScore(piece, weights)
  return {
    current,
    base,
    expected: result.expected,
    chance: result.chance,
    // Only credit improvements that still require spending materials.
    gain: Math.max(0, result.gain - Math.max(0, current - base)),
    baseline: worn === benchmark ? "worn" : ready ? "available" : "none",
    companion,
    pairedReference: worn !== benchmark && ready?.paired,
  }
}

// A manually selected main stat or another owner's piece can be outside the
// recommendation pool. Compare it without changing the pool or the outline.
export function unrankedProjection(
  item: Artifact,
  artifacts: Artifact[],
  set: Context,
  initial?: Artifact,
  prepared?: NextRolls,
) {
  const { profile, fits, borrow } = set
  if (item.rarity !== 5 || !fits(item)) return
  const { weights } = profile
  const owner = wielderKey(profile.key)
  let worn: number | undefined
  let ready: Benchmark | undefined
  let original = false
  for (const piece of artifacts) {
    if (piece.slotKey !== item.slotKey) continue
    // A sync can replace the worn item with its enhanced version. Keep its
    // starting score and never let the finished item compete against itself.
    if (piece === item || piece === initial || (item.guid && item.guid === piece.guid)) {
      if (piece.location === owner && (initial ?? piece).level < 20) {
        worn = pieceScore(initial ?? piece, weights)
        original = !!initial && initial.level < item.level
      }
      continue
    }
    if (piece.location === owner) worn = pieceScore(piece, weights)
    else if (
      piece.rarity === 5 &&
      piece.level === 20 &&
      piece.mainStatKey === item.mainStatKey &&
      (borrow || !piece.location) &&
      fits(piece)
    )
      ready = stronger(ready, piece, set)
  }
  const result = project(item, set, worn, ready, prepared)
  if (result) return { ...result, original: original && result.baseline === "worn" }
}

export function upgrades({ artifacts, characters, settings, borrow }: EnhancementInput) {
  const rows: Upgrade[] = []
  for (const character of new Set(characters)) {
    const owner = wielderKey(character)
    const set = enhancementSet(artifacts, character, settings, borrow)
    const { profile, fits } = set
    const candidates = []
    const equipped = new Map<SlotKey, number>()
    const available = new Map<string, Benchmark>()
    for (const [index, piece] of artifacts.entries()) {
      const worn = piece.location === owner
      const slot = piece.slotKey
      // Changing the target must not lower the equipped score to beat.
      if (worn) equipped.set(slot, pieceScore(piece, profile.weights))
      if (piece.rarity !== 5 || (!borrow && piece.location && !worn) || !fits(piece)) continue
      const fit = scoreMain(piece, profile)
      if (fit === "excluded" || fit === "fallback") continue
      const alternate = fit === "alternate"
      const group = `${slot}/${piece.mainStatKey}`
      if (piece.level === 20 && !worn)
        available.set(group, stronger(available.get(group), piece, set))
      if (piece.level < 20) candidates.push({ index, piece, group, alternate })
    }
    for (const { index, piece, group, alternate } of candidates) {
      const projection = project(piece, set, equipped.get(piece.slotKey), available.get(group))
      if (!projection) continue
      rows.push({
        ...projection,
        index,
        character,
        slot: piece.slotKey,
        offSet: setFactor(piece, profile) < 1,
        alternate,
      })
    }
  }
  // The highlighted tile must maximize the same gain the overlay displays.
  // With no benchmark, keep the set preference for projected scores.
  function priority(row: Upgrade) {
    return row.baseline === "none" ? row.expected * (row.offSet ? OFF_SET : 1) : row.gain
  }
  return rows.sort(
    (a, b) =>
      Number(b.baseline !== "none") - Number(a.baseline !== "none") ||
      priority(b) - priority(a) ||
      Number(!!a.offSet) - Number(!!b.offSet) ||
      Number(!!a.alternate) - Number(!!b.alternate) ||
      b.chance - a.chance ||
      b.expected - a.expected ||
      a.index - b.index,
  )
}

export type Focus = {
  character?: string
  carried?: boolean
  slot?: SlotKey
  index?: number
  possible?: number
  ambiguous?: boolean
}

function improves(row: Upgrade) {
  return row.gain > 1e-8 && row.expected > row.current + 1e-8
}

export function candidateCounts(rows: Upgrade[]) {
  const counts = { total: rows.length, offSet: 0, alternate: 0, improving: 0 }
  for (const row of rows) {
    if (row.offSet) counts.offSet++
    if (row.alternate) counts.alternate++
    if (improves(row)) counts.improving++
  }
  return counts
}

export function selectUpgrade(rows: Upgrade[], focus: Focus) {
  // A missing name must not turn the overlay into an account-wide search.
  const scope = rows.filter(
    row => focus.character === row.character && (!focus.slot || focus.slot === row.slot),
  )
  // A piece already ahead of the benchmark can still have no useful roll left.
  const best = scope.find(improves)
  const target = best ?? scope[0]
  const selected = scope.find(row => row.index === focus.index)
  return {
    best,
    target,
    count: scope.length,
    selected,
    matched: !!best && best.index === focus.index,
  }
}

// A slot can have a real zero, no comparable candidate, or a positive gain.
// Keep all five in scope even when the game is showing a single slot.
export function slotGains(rows: Upgrade[], character: string) {
  const gains = new Map<SlotKey, number>()
  for (const row of rows) {
    if (row.character !== character || row.baseline === "none") continue
    const gain = improves(row) ? row.gain : 0
    gains.set(row.slot, Math.max(gains.get(row.slot) ?? 0, gain))
  }
  return gains
}
