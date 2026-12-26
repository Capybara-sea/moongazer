// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { SlotKey } from "@/domain/good"
import type { Weights } from "./profiles"
import { compareSets, enumerateBuilds } from "./setSearch"
import type { DamageInput, Engine } from "./ysin"

export type Part = {
  slot: SlotKey
  set: string
  main: { type: string; value: number }
  subs: Weights
}
export type Candidate = Part & {
  group: number
  index: number
  worn: boolean
  preferred: boolean
}

export type DamageSearch = {
  kind: "search"
  base: Omit<DamageInput, "artifactData">
  slots: Candidate[][]
  required: number
  skipped?: number
  verifyFrom?: number[]
}

export type DamageResult = {
  indices: number[]
  rotation?: string
  tested: number
  total: number
  unavailable?: number
  checking?: boolean
  leaders: { indices: number[]; damage: number }[]
}

export function combine(parts: Part[]) {
  const counts = new Map<string, number>()
  const mainStats: Record<string, Part["main"]> = {}
  const totalSubStats: Weights = {}
  for (const { slot, set, main, subs } of parts) {
    counts.set(set, (counts.get(set) ?? 0) + 1)
    mainStats[slot] = main
    for (const [name, value] of Object.entries(subs))
      totalSubStats[name] = (totalSubStats[name] ?? 0) + value
  }
  const activeSetIds = [...counts].flatMap(([id, count]) =>
    Array.from({ length: Math.floor(count / 2) }, (_, i) => `2${id}${i}`),
  )
  return { activeSetIds, mainStats, totalSubStats }
}

function valid(row: Candidate[], required: number) {
  if (row.length !== 5) return false
  for (let group = 0; group < required; group++) {
    if (row.filter(c => c.group === group).length < 4 / required) return false
  }
  return true
}

// One starting build per legal placement of the required sets. Moving the
// off-set piece or swapping the two pairs may require several changes at once.
function patterns(slots: Candidate[][], required: number) {
  let rows: Candidate[][] = [[]]
  for (const slot of slots) {
    const first = slot.filter((c, i) => slot.findIndex(item => item.group === c.group) === i)
    rows = rows.flatMap(row => first.map(item => [...row, item]))
  }
  return rows.filter(row => valid(row, required))
}

export async function searchDamage(
  search: DamageSearch,
  evaluate: Engine["evaluate"],
  progress?: (result: DamageResult) => void,
): Promise<DamageResult> {
  const { slots, base, required, verifyFrom } = search
  const seeds = required ? patterns(slots, required) : []
  // Group placements are disjoint. Counting each product separately avoids
  // walking invalid combinations when a set is locked.
  const pools = required
    ? seeds.map(row => row.map((p, i) => slots[i]?.filter(q => q.group === p.group) ?? []))
    : [slots]
  const total = pools.reduce((n, pool) => n + pool.reduce((size, slot) => size * slot.length, 1), 0)
  const exhaustive = total <= 2500 || !!verifyFrom
  const leaders = new Map<string, { indices: number[]; damage: number }>()
  let tested = 0
  let unavailable = 0
  let updated = performance.now()
  const seen = new Map<string, number>()
  let rotation = base.rotation
  let best: Candidate[] = []
  let value = 0
  function answer(checking = false): DamageResult {
    const indices = best.map(c => c.index)
    return {
      indices,
      tested,
      rotation,
      total,
      unavailable,
      checking,
      leaders: [...leaders.values()].sort((a, b) => b.damage - a.damage).slice(0, 3),
    }
  }
  async function measure(row: Candidate[]) {
    const indices = row.map(item => item.index)
    const key = exhaustive ? "" : indices.join(",")
    const known = seen.get(key)
    if (known !== undefined) return known
    const artifactData = combine(row)
    const result = await evaluate({ ...base, rotation, artifactData })
    // Once Ysin has chosen a rotation, keep it fixed for the whole comparison.
    const damage =
      result &&
      Number.isFinite(result.expected) &&
      result.expected > 0 &&
      (!rotation || result.rotation === rotation)
        ? result.expected
        : 0
    if (damage > value) {
      rotation ??= result?.rotation
      best = row
      value = damage
    }
    if (!exhaustive) seen.set(key, damage)
    tested++
    if (!damage) unavailable++
    if (damage) {
      const bonuses = [...artifactData.activeSetIds].sort().join(",")
      if (damage > (leaders.get(bonuses)?.damage ?? 0)) leaders.set(bonuses, { indices, damage })
    }
    if (verifyFrom && progress && performance.now() - updated >= 500) {
      progress(answer(true))
      updated = performance.now()
    }
    return damage
  }
  const worn = slots.flatMap(slot => slot.filter(item => item.worn).slice(0, 1))
  if (exhaustive) {
    const first = verifyFrom ?? (valid(worn, required) ? worn.map(item => item.index) : [])
    const start = pools.find(pool => pool.every((slot, i) => slot.some(p => p.index === first[i])))
    if (start) await enumerateBuilds(start, first, measure)
    for (const pool of pools) if (pool !== start) await enumerateBuilds(pool, [], measure)
    return answer()
  }
  if (valid(worn, required)) await measure(worn)
  if (!required) {
    const start = slots.map(slot => slot[0]).filter(item => !!item)
    if (start.length === 5) await compareSets(slots, start, measure)
  } else {
    const ranked = []
    for (const row of seeds) ranked.push({ row, damage: await measure(row) })
    ranked.sort((a, b) => b.damage - a.damage)

    // Test every eligible piece in a legal build, including groups that cannot
    // replace a single piece in the current winner. Then try their combinations.
    const choices = slots.map(() => new Map<number, Candidate>())
    for (const { row } of ranked) {
      for (const [i, seed] of row.entries()) {
        const group = choices[i]
        if (!group || group.has(seed.group)) continue
        let chosen = seed
        let highest = await measure(row)
        for (const piece of slots[i] ?? []) {
          if (piece.group !== seed.group || piece === seed) continue
          const damage = await measure(row.with(i, piece))
          if (damage > highest) {
            highest = damage
            chosen = piece
          }
        }
        group.set(seed.group, chosen)
      }
    }
    for (const { row } of ranked) {
      await measure(row.map((piece, i) => choices[i]?.get(piece.group) ?? piece))
    }
  }
  // Recompute marginal damage after changes to caps and set bonuses.
  for (let pass = 0; best.length && pass < 2; pass++) {
    const start = best
    for (const [index, slot] of slots.entries()) {
      for (const item of slot) {
        const row = best.with(index, item)
        if (valid(row, required)) await measure(row)
      }
    }
    if (start === best) break
  }
  return answer()
}
