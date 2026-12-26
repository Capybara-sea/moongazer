// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { mainProbability, type Outcome, slotProbability, slots } from "./discDrops"
import { calibrateK } from "./discPlanning"
import { budget, defaultDraws, type Points, type Policy, points } from "./discPolicy"

type Mass = Points & { p: number }
type Drops = (main: string) => Outcome[]

function compress(plan: Policy, rows: Outcome[]) {
  const byScore = new Map<number, Mass>()
  for (const row of rows) {
    const { crit, other } = points(plan, row.rolls)
    const key = crit * 10000 + other
    const prev = byScore.get(key)
    if (prev) prev.p += row.p
    else byScore.set(key, { crit, other, p: row.p })
  }
  return Array.from(byScore.values())
}

// Each rival either always qualifies, never qualifies or crosses once.
// An exact tie qualifies, so no crossing can beat both adjacent intervals.
export function peakRarity(rows: Mass[], target: Points, low: number) {
  let mass = 0
  const events = new Map<number, number>()
  for (const { crit, other, p } of rows) {
    const slope = crit - target.crit
    const offset = other - target.other
    const atLow = slope * low + offset
    if (atLow > 1e-8 || (Math.abs(atLow) <= 1e-8 && (slope >= 0 || low === 1))) mass += p
    if (slope === 0) continue
    const crossing = -offset / slope
    if (crossing > low + 1e-12 && crossing < 1 - 1e-12) {
      events.set(crossing, (events.get(crossing) ?? 0) + Math.sign(slope) * p)
    }
  }
  let min = Infinity,
    start = low,
    k = 1
  for (const end of [...events.keys(), 1].sort((a, b) => a - b)) {
    if (mass < min - 1e-15) {
      k = (start + end) / 2
      min = mass
    }
    start = end
    mass += events.get(end) ?? 0
  }
  return { k, probability: Math.max(0, Math.min(min, 1)) }
}

// The 2,000 + 2,000 ranges use the large reference runs. At other
// budgets, draw the same two pools for all k and compare the 15 legal splits.
function calibratedFloor(plan: Policy, pair: string, table: (main: string) => Mass[]) {
  if (plan.kMin !== undefined) return plan.kMin
  if (plan.critBudget === undefined) return 1
  const star = plan.agent === "1601"
  const n = plan.draws[plan.four] ?? defaultDraws
  const m = plan.draws[pair] ?? defaultDraws
  const target = budget(plan, pair)
  if (n === defaultDraws && m === defaultDraws) {
    if (star) return 0.7
    if ((plan.critBudget ?? 0) > 50) return pair === "31000" ? 0.2 : 1
    return pair === "31000" ? 0.085 : 0.105
  }
  let seed = 20261225
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const outcomes: { end: number; slot: number; row: Points }[] = []
  let end = 0
  for (const [i, slot] of slots.entries()) {
    for (const main of plan.allowed[slot] ?? []) {
      const q = slotProbability(slot) * mainProbability(slot, main)
      for (const row of table(main)) {
        end += q * row.p
        outcomes.push({ end, slot: i, row })
      }
    }
  }
  const grid = star
    ? Array.from({ length: 41 }, (_, i) => i / 40)
    : [
        ...Array.from({ length: 50 }, (_, i) => i / 200),
        ...Array.from({ length: 16 }, (_, i) => 0.25 + i / 20),
      ]
  const sums = grid.map(() => 0)
  let valid = 0
  const best = new Float64Array(12)
  const crit = new Float64Array(12)
  for (let trial = 0; trial < 128; trial++) {
    // For equal CRIT contributions only the largest remaining score can
    // win. Keep the same random tie-break across the entire k sweep.
    const available = new Map<number, { slot: number; row: Points; tie: number }>()
    for (let i = 0; i < n + m; i++) {
      const v = random()
      if (v >= end) continue
      let lo = 0,
        hi = outcomes.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if ((outcomes[mid]?.end ?? 1) <= v) lo = mid + 1
        else hi = mid
      }
      const hit = outcomes[lo]
      if (hit) {
        const slot = hit.slot + (i < n ? 0 : 6)
        const key = slot * 10000 + hit.row.crit
        const previous = available.get(key)
        const tie = random() * 1e-5
        if (!previous || hit.row.other + tie > previous.row.other + previous.tie)
          available.set(key, { slot, row: hit.row, tie })
      }
    }
    const pool = [...available.values()]
    let complete = true
    for (const [idx, k] of grid.entries()) {
      best.fill(-1e8)
      crit.fill(0)
      for (const { slot, row, tie } of pool) {
        const score = row.crit * k + row.other + tie
        if (score > (best[slot] ?? -1e8)) {
          best[slot] = score
          crit[slot] = row.crit
        }
      }
      let score = -Infinity,
        chosen = 0
      for (let a = 0; a < 5; a++)
        for (let b = a + 1; b < 6; b++) {
          let v = 0,
            c = 0
          for (let i = 0; i < 6; i++) {
            const pos = i === a || i === b ? i + 6 : i
            v += best[pos] ?? 0
            c += crit[pos] ?? 0
          }
          if (v > score) {
            score = v
            chosen = c
          }
        }
      if (score < 0) {
        complete = false
        break
      }
      sums[idx] = (sums[idx] ?? 0) + chosen
    }
    if (complete) valid++
  }
  if (!valid) return 1
  const samples = grid.map((k, i) => ({ k, average: { crit: (sums[i] ?? 0) / valid } }))
  return calibrateK(n + m, samples, { crit: target }, [0, 1]).chosen
}

export function rarityModel(plan: Policy, drops: Drops) {
  const tables = new Map<string, Mass[]>()
  function table(main: string) {
    let rows = tables.get(main)
    if (!rows) {
      rows = compress(plan, drops(main))
      tables.set(main, rows)
    }
    return rows
  }
  const floors = new Map<string, number>()
  const byBudget = new Map<string, number>()
  for (const pair of plan.two) {
    const reference = `${plan.draws[pair]}/${budget(plan, pair)}`
    const k = byBudget.get(reference) ?? calibratedFloor(plan, pair, table)
    byBudget.set(reference, k)
    floors.set(pair, k)
  }
  const low = Math.min(1, ...floors.values())
  const cache = new Map<string, { rarity: number; k: number }>()
  function peak(set: string, slot: string, main: string, v: Points) {
    const target = { crit: v.crit, other: v.other - Math.round((plan.penalty[set] ?? 0) * 1000) }
    const floor = floors.get(set) ?? low
    const key = [slot, main, target.crit, target.other, floor].join("/")
    const saved = cache.get(key)
    if (saved) return saved
    const { k, probability } = peakRarity(table(main), target, floor)
    const p = slotProbability(slot) * mainProbability(slot, main) * probability
    const result = { k, rarity: 1 / Math.max(p, Number.EPSILON) }
    cache.set(key, result)
    return result
  }
  return { low, peak }
}
