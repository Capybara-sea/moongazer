// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { wielderKey } from "@/domain/builds"
import type { Artifact, SlotKey } from "@/domain/good"
import type { EnhancementInput } from "./enhancement"
import { enhancementSet } from "./enhancementSet"
import { presetFor, SUBSTATS, suitableMain, type Weights } from "./profiles"
import { ceiling, expectedScore, initialTier, pieceScore } from "./score"
import { type Engine, ysinPiece, ysinWeights } from "./ysin"

export const rareDraws = 2000
type Curve = { score: number; draws: number }[]
type Estimate = { score: number; draws: number; adjusted: number; off: boolean }
export type Rating = Estimate & { character: string; peak: number; benchmark: number }
export type Disposition = "protected" | "keep" | "discard" | "review"
export type Verdict = {
  state: Disposition
  rating?: Rating
  users: number
  use?: "onSet" | "loose"
}
export type DiscardCounts = { total: number; discard: number; onSet: number; loose: number }
export type DiscardSummary = {
  count: number
  reviewed: number
  roster: number
  bySet: Map<string, DiscardCounts>
  bySlot: Map<SlotKey, DiscardCounts>
}
export type DiscardReport = DiscardSummary & { rows: Verdict[] }

function countPiece<K>(groups: Map<K, DiscardCounts>, key: K, row: Verdict) {
  const counts = groups.get(key) ?? { total: 0, discard: 0, onSet: 0, loose: 0 }
  counts.total++
  if (row.state === "discard") counts.discard++
  else if (row.use) counts[row.use]++
  groups.set(key, counts)
}

// A drop count is the reciprocal tail probability. Penalize the drop
// count, then invert the same discrete distribution to recover points.
export function equivalent(curve: Curve, score: number, off: boolean): Estimate | undefined {
  let lo = 0
  let hi = curve.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((curve[mid]?.score ?? 0) < score - 1e-8) lo = mid + 1
    else hi = mid
  }
  const entry = curve[lo]
  if (!entry || !Number.isFinite(entry.draws)) return
  if (!off) return { score, draws: entry.draws, adjusted: score, off }
  const draws = Math.max(1, entry.draws / 10)
  hi = lo
  lo = 0
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((curve[mid]?.draws ?? 0) < draws) lo = mid + 1
    else hi = mid
  }
  const a = curve[lo - 1]
  const b = curve[lo]
  if (!b) return
  const fraction =
    a && b.draws > a.draws ? Math.log(draws / a.draws) / Math.log(b.draws / a.draws) : 0
  const adjusted = a ? a.score + fraction * (b.score - a.score) : 0
  return { score, draws, adjusted: Math.min(score, adjusted), off }
}

function protectedPiece(p: Artifact) {
  return p.lock || !!p.location || p.level !== 0 || p.astralMark || p.elixirCrafted
}

function known(p: Artifact) {
  const lines = [...p.substats, ...p.unactivatedSubstats]
  return (
    p.rarity === 5 &&
    p.level >= 0 &&
    p.level <= 20 &&
    p.substats.length >= (p.level < 4 ? 3 : 4) &&
    lines.length <= 4 &&
    new Set(lines.map(s => s.key)).size === lines.length &&
    lines.every(
      s =>
        s.value > 0 &&
        s.key !== p.mainStatKey &&
        SUBSTATS.some(k => k === s.key) &&
        (p.level >= 4 || initialTier(s) >= 0),
    )
  )
}

export function discardRadar(
  input: EnhancementInput,
  tables: ReturnType<Engine["rarityTables"]>,
): DiscardReport {
  const { artifacts, settings } = input
  const kept = new Set(input.kept)
  const characters = [...new Set(input.characters)]
  const rows: Verdict[] = artifacts.map(p => ({
    state: protectedPiece(p) || (p.guid && kept.has(p.guid)) ? "protected" : "review",
    users: 0,
  }))
  // Protection prevents disposal, but a locked or worn piece can still
  // have a set use. Count those pieces against the same owned roster.
  const pieces = artifacts.flatMap((piece, index) => (known(piece) ? [{ piece, index }] : []))
  const blocked = new Set<number>()
  const curves = new Map<string, Curve>()
  function distribution(p: Artifact, weights: Weights) {
    const key = [p.slotKey, p.mainStatKey, ...SUBSTATS.map(s => weights[s] ?? 0)].join("/")
    let curve = curves.get(key)
    if (!curve) {
      curve = tables(ysinPiece(p), ysinWeights(weights))
      if (curve) curves.set(key, curve)
    }
    return curve
  }
  for (const character of characters) {
    const owner = wielderKey(character)
    const preset = presetFor(character)
    const { profile, companion } = enhancementSet(artifacts, character, settings, false)
    const { weights, sets } = profile
    if ((!preset && !settings.overrides[character]) || !Object.values(weights).some(w => w > 0)) {
      for (const { index } of pieces) blocked.add(index)
      continue
    }
    const targets = new Set(
      settings.overrides[character] ? sets : [...sets, ...(preset?.sets ?? [])],
    )
    const off = (item: Artifact) => targets.size > 0 && !targets.has(item.setKey)
    const best = new Map<string, number>()
    const group = (p: Artifact) => `${p.slotKey}/${p.mainStatKey}`
    for (const { piece: item } of pieces) {
      if (
        item.level !== 20 ||
        (item.location && item.location !== owner) ||
        !suitableMain(item, profile)
      )
        continue
      const curve = distribution(item, weights)
      if (!curve) continue
      const value = equivalent(curve, pieceScore(item, weights), off(item))
      if (!value) continue
      const id = group(item)
      best.set(id, Math.max(best.get(id) ?? 0, value.adjusted))
      const same = `${id}/${item.setKey}`
      best.set(same, Math.max(best.get(same) ?? 0, value.adjusted))
    }
    for (const { piece, index } of pieces) {
      const row = rows[index]
      if (!row || !suitableMain(piece, profile)) continue
      const curve = distribution(piece, weights)
      const max = ceiling(piece, weights)
      const loose = !targets.has(piece.setKey)
      const peak = curve && max !== undefined && equivalent(curve, max, off(piece))
      const expected = curve && equivalent(curve, expectedScore(piece, weights), off(piece))
      if (!expected || !peak) {
        blocked.add(index)
        continue
      }
      row.users++
      // A loose rival cannot replace a required set piece in every build.
      const id = group(piece)
      const benchmark = best.get(loose ? id : `${id}/${piece.setKey}`) ?? 0
      // A matching piece can release the current free slot. For other
      // pieces allow a future replacement to cover their set requirement.
      const release = Math.max(0, companion(piece)?.delta ?? 0)
      const potential = peak.adjusted + release
      // A finished item may itself be the reference. A tie with itself
      // does not make it useless. An unfinished item must still beat it.
      const finished = piece.level === 20 && peak.adjusted > 0 && potential >= benchmark
      const keep =
        piece.location === owner ||
        finished ||
        potential > benchmark + 1e-8 ||
        peak.draws >= rareDraws
      if (!benchmark) blocked.add(index)
      // An on-set use takes precedence across the whole roster, even
      // when an off-set user gives this piece a higher score.
      if ((row.use && !keep) || (row.use === "onSet" && loose)) continue
      const rating = { ...expected, character, benchmark, peak: potential }
      if (
        !row.rating ||
        (keep && (!row.use || (row.use === "loose" && !loose))) ||
        rating.draws > row.rating.draws ||
        (rating.draws === row.rating.draws && rating.adjusted > row.rating.adjusted)
      )
        row.rating = rating
      if (keep) {
        row.use = loose ? "loose" : "onSet"
        if (row.state !== "protected") row.state = "keep"
      }
    }
  }
  let count = 0
  let reviewed = 0
  const bySet = new Map<string, DiscardCounts>()
  const bySlot = new Map<SlotKey, DiscardCounts>()
  for (const [index, row] of rows.entries()) {
    if (row.state === "review" && row.users && !blocked.has(index)) {
      row.state = "discard"
      count++
    }
    if (row.state === "review") reviewed++
    const item = artifacts[index]
    if (item) {
      countPiece(bySet, item.setKey, row)
      countPiece(bySlot, item.slotKey, row)
    }
  }
  return { rows, count, reviewed, roster: characters.length, bySet, bySlot }
}
