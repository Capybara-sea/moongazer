// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { wielderKey } from "@/domain/builds"
import { type Artifact, type SlotKey, type Substat, substats } from "@/domain/good"
import { num, record, str } from "@/domain/json"
import { exactSubstats } from "@/domain/rolls"
import type { Batch } from "@/lib/backend/sync"
import {
  catalog,
  type Profile,
  presetFor,
  profileFor,
  type Settings,
  suitableMain,
} from "./profiles"
import { expectedScore, forecast, pieceScore, setFactor } from "./score"

export type ChangeKind = "obtained" | "enhanced" | "reshaped"
export type ArtifactChange = {
  guid: string
  kind: ChangeKind
  from?: number
  at: number
  previous?: Substat[]
  rollsBefore?: string
}

/** A batch can carry several fields of one piece, in any order. Enhancement
 * takes precedence over the accompanying rolls. Consumed fodder has no row. */
export function artifactChanges(batch: Batch): ArtifactChange[] {
  const rows = new Map<string, ArtifactChange>()
  const removed = new Set<string>()
  for (const { path, before, after } of batch.changes) {
    const [section, guid, field] = path
    if (section !== "artifacts" || !guid) continue
    const entry = rows.get(guid) ?? { guid, at: batch.at }
    if (!field) {
      if (after === null) removed.add(guid)
      else if (before === null && (num(record(after)?.rarity) ?? 5) >= 4 && !rows.has(guid))
        rows.set(guid, { ...entry, kind: "obtained" })
    } else if (field === "level" && (num(after) ?? 0) > (num(before) ?? 0)) {
      rows.set(guid, { ...entry, kind: "enhanced", from: num(before) ?? 0 })
    } else if (field === "substats" || field === "gi_rolls") {
      const prior =
        field === "substats" ? { previous: substats(before) } : { rollsBefore: str(before) }
      rows.set(guid, { kind: "reshaped", ...entry, ...prior })
    }
  }
  return [...rows.values()]
    .filter(row => !removed.has(row.guid))
    .sort((a, b) => priority[b.kind] - priority[a.kind])
}

const priority = { enhanced: 2, reshaped: 1, obtained: 0 }

/** Compare by stat name. Reshaping can reorder the lines, and a +4 enhancement
 * can reveal a new fourth stat. Prefer the exact rolls on both sides. */
export function rollChanges(piece: Artifact, change: ArtifactChange) {
  if (!change.previous?.length) return []
  const old = exactSubstats({
    ...piece,
    level: change.from ?? piece.level,
    rolls: change.rollsBefore,
    substats: change.previous,
  })
  const deltas = new Map(old.map(({ key, value }) => [key, -value]))
  for (const { key, value } of exactSubstats(piece)) deltas.set(key, (deltas.get(key) ?? 0) + value)
  return Array.from(deltas, ([key, value]) => ({ key, value })).filter(
    ({ key, value }) => Math.abs(value) > (key.endsWith("_") ? 0.06 : 0.6),
  )
}

/** Use the same order for the radar, the alert and its click target. */
export function changedArtifacts(
  changes: readonly ArtifactChange[],
  inventory: readonly Artifact[],
) {
  const byId = new Map(inventory.map(piece => [piece.guid, piece]))
  return changes
    .flatMap(change => {
      const piece = byId.get(change.guid)
      return piece && piece.rarity >= 4 ? [{ change, piece }] : []
    })
    .sort(
      (a, b) =>
        b.change.at - a.change.at ||
        priority[b.change.kind] - priority[a.change.kind] ||
        b.piece.rarity - a.piece.rarity,
    )
}

export type Target = { profile: Profile; worn: Partial<Record<SlotKey, Artifact>> }

export function targetsFor(inventory: readonly Artifact[], settings: Settings, keys?: string[]) {
  const worn = new Map<string, Target["worn"]>()
  for (const piece of inventory) {
    if (!piece.location) continue
    const slots: Target["worn"] = worn.get(piece.location) ?? {}
    slots[piece.slotKey] = piece
    worn.set(piece.location, slots)
  }
  const targets = new Map<string, Target[]>()
  const all = [...Object.keys(catalog?.profiles ?? {}), ...Object.keys(settings.overrides)]
  for (const key of new Set(keys ?? all)) {
    const base = profileFor(key, settings)
    const sets = settings.overrides[key] ? base.sets : (presetFor(key)?.sets ?? [])
    if (!sets.length && !settings.overrides[key]) continue
    for (const set of sets.length ? sets : [""]) {
      const profile = settings.overrides[key] ? base : { ...base, sets: [set] }
      const bucket = targets.get(set) ?? []
      bucket.push({ profile, worn: worn.get(wielderKey(key)) ?? {} })
      targets.set(set, bucket)
    }
  }
  return targets
}

export function setTargets(piece: Artifact, targets: Map<string, Target[]>) {
  return [...(targets.get(piece.setKey) ?? []), ...(targets.get("") ?? [])]
}

export function matches(piece: Artifact, targets: Map<string, Target[]>) {
  return setTargets(piece, targets).filter(({ profile }) => suitableMain(piece, profile))
}

export function candidate(piece: Artifact, { profile, worn: slots }: Target) {
  const equipped = slots[piece.slotKey]
  const base = equipped ? pieceScore(equipped, profile.weights) : 0
  const expected = expectedScore(piece, profile.weights)
  const rank = expected * setFactor(piece, profile)
  const worn = equipped === piece || (!!equipped?.guid && equipped.guid === piece.guid)
  const suitable = suitableMain(piece, profile)
  const comparable = !!equipped && !worn && suitable && suitableMain(equipped, profile)
  return {
    piece,
    profile,
    base,
    expected,
    rank,
    equipped,
    worn,
    suitable,
    comparable,
    delta: comparable ? expected - base : 0,
  }
}

export function rankCandidate(a: ReturnType<typeof candidate>, b: ReturnType<typeof candidate>) {
  return (
    Number(b.suitable) - Number(a.suitable) ||
    b.delta - a.delta ||
    Number(b.comparable) - Number(a.comparable) ||
    b.rank - a.rank
  )
}

// The overlay character also scopes the live verdict. Off-set pieces need
// an assessment for that character even if someone else uses their set.
export function changeCandidate(
  piece: Artifact,
  inventory: readonly Artifact[],
  settings: Settings,
  characters: string[],
  character: string,
) {
  if (character) {
    if (!characters.includes(character)) return
    const owner = wielderKey(character)
    const equipped = inventory.find(p => p.slotKey === piece.slotKey && p.location === owner)
    return candidate(piece, {
      profile: profileFor(character, settings),
      worn: { [piece.slotKey]: equipped },
    })
  }
  return matches(piece, targetsFor(inventory, settings, characters))
    .map(target => candidate(piece, target))
    .sort(rankCandidate)[0]
}

export function radar(
  inventory: readonly Artifact[],
  targets: Map<string, Target[]>,
  includeMax = false,
) {
  const found: ReturnType<typeof candidate>[] = []
  for (const piece of inventory) {
    if (piece.rarity !== 5 || (!includeMax && piece.level >= 20)) continue
    let best: ReturnType<typeof candidate> | undefined
    for (const target of matches(piece, targets)) {
      const row = candidate(piece, target)
      if (!best || rankCandidate(row, best) < 0) best = row
    }
    if (best) found.push(best)
  }
  return found.sort(rankCandidate)
}

export function assessment(row: ReturnType<typeof candidate>) {
  const { piece, profile, base } = row
  const current = pieceScore(piece, profile.weights)
  const prediction = forecast(piece, profile.weights, base)
  if (!row.suitable) return { current, prediction, verdict: "differentMain" as const }
  if (row.worn) return { current, prediction, verdict: "worn" as const }
  if (!row.comparable) return { current, prediction, verdict: "noComparison" as const }
  if (!prediction) return { current, prediction, verdict: "noPrediction" as const }
  if (current > base + 1e-8) return { current, prediction, verdict: "upgrade" as const }
  if (prediction.best <= base + 1e-8) return { current, prediction, verdict: "hold" as const }
  return {
    current,
    prediction,
    verdict: row.delta > 0 ? ("continue" as const) : ("possible" as const),
  }
}
