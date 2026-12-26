// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { GameGear } from "@/lib/backend/games"
import { allocate, type InventoryDisc } from "./discBuilds"
import {
  discStages,
  dropTable,
  finishDisc,
  mainProbability,
  type Outcome,
  slotProbability,
  slots,
} from "./discDrops"
import { craftAction, type ResourceAction, rankResourceActions } from "./discPlanning"
import {
  activePolicies,
  type DiscSettings,
  defaultDraws,
  eligible,
  type Policy,
  points,
} from "./discPolicy"
import { rarityModel } from "./discRarity"
import { discMains, normalize } from "./discScore"

export type DiscRequest = {
  gear: GameGear[]
  settings: DiscSettings
  attendant: boolean
  complete: boolean
}
export type Upgrade = {
  index: number
  agent: string
  gain: number
  chance: number
  rare: number
  ceiling: number
  k: number
}
export type Stage = { sets: readonly [string, string]; gain: number }
export type Advice = {
  upgrades: Upgrade[]
  stages: Stage[]
  crafts: ResourceAction[]
  slots: number
  floor: number
}
export type DiscAnalysis = {
  agents: Record<string, Advice>
  all: Advice
  discard: number[]
  outside: number[]
  approximate: boolean
  complete: boolean
}

function inventory(gear: GameGear[]) {
  const pool: InventoryDisc[] = []
  for (const [index, disc] of gear.entries()) {
    if (disc.ownerUnknown || disc.rarity !== "S") continue
    const parsed = normalize(disc)
    if (!parsed) continue
    pool.push({
      index,
      main: parsed.main,
      rolls: parsed.currentByStat,
      set: disc.set,
      slot: disc.slot,
      level: disc.level,
      owner: disc.owner,
      locked: disc.locked,
    })
  }
  return pool
}

function blank(slots = 0, floor = 1): Advice {
  return { slots, floor, upgrades: [], stages: [], crafts: [] }
}
function priority(a: Upgrade, b: Upgrade) {
  return b.gain - a.gain || b.rare - a.rare || b.chance - a.chance || a.index - b.index
}
function agentModel(
  plan: Policy,
  allocation: ReturnType<typeof allocate>,
  drops: ReturnType<typeof dropTable>,
) {
  const { best, gain } = allocation.compare(plan)
  const { peak, low } = rarityModel(plan, drops)
  return { plan, gain, peak, advice: blank(best.pieces.length, low) }
}

type Model = ReturnType<typeof agentModel>
function evaluate(piece: InventoryDisc, models: Model[], result: DiscAnalysis) {
  const { set, slot, main, index, level, owner } = piece
  const users = models.filter(
    ({ plan }) => (!owner || plan.agent === owner) && eligible(plan, set, slot, main),
  )
  const disposable = result.complete && models.length > 0 && !owner && !piece.locked && level === 0
  if (!users.length) {
    if (disposable) result.outside.push(index)
    return
  }
  const outcomes = finishDisc(main, piece.rolls, level)
  const combined = new Float64Array(outcomes.length)
  const rare = new Float64Array(outcomes.length)
  const options: Upgrade[] = []
  for (const { plan, gain, peak, advice } of users) {
    const row: Upgrade = { index, agent: plan.agent, gain: 0, chance: 0, rare: 0, ceiling: 0, k: 1 }
    for (const [i, { rolls, p }] of outcomes.entries()) {
      const v = points(plan, rolls)
      const change = gain(set, slot, v)
      const hit = peak(set, slot, main, v)
      if (hit.rarity > row.ceiling) {
        row.ceiling = hit.rarity
        row.k = hit.k
      }
      if (hit.rarity >= (plan.draws[set] ?? defaultDraws) - 1e-8) {
        row.rare += p
        rare[i] = p
      }
      if (change > 0) {
        row.gain += p * change
        row.chance += p
        combined[i] = Math.max(combined[i] ?? 0, change)
      }
    }
    options.push(row)
    advice.upgrades.push(row)
  }
  const best = options.sort(priority)[0]
  if (!best) return
  // Decide who can use the result after the rolls are known. A shared
  // candidate contributes to only one Agent in each possible outcome.
  const joint = { ...best, gain: 0, chance: 0, rare: 0 }
  for (const [i, { p }] of outcomes.entries()) {
    const gain = combined[i] ?? 0
    joint.gain += gain * p
    if (gain > 0) joint.chance += p
    joint.rare += rare[i] ?? 0
  }
  result.all.upgrades.push(joint)
  if (
    disposable &&
    !result.approximate &&
    users.every(m => m.advice.slots === 6) &&
    joint.chance === 0 &&
    joint.rare === 0
  )
    result.discard.push(index)
}

export function rankSources(gains: Map<string, number[]>) {
  const entries = new Map<string, number>()
  const crafts: ResourceAction[] = []
  for (const [set, slotValues] of gains) {
    let random = 0
    for (const [i, slot] of slots.entries()) {
      const v = slotValues[i] ?? 0
      random += v * slotProbability(slot)
      if (v > 0) crafts.push(craftAction(set, v, slot))
    }
    entries.set(set, random)
    if (random > 0) crafts.push(craftAction(set, random))
  }
  const stages = discStages
    .map(sets => ({
      sets,
      gain: ((entries.get(sets[0]) ?? 0) + (entries.get(sets[1]) ?? 0)) / 2,
    }))
    .filter(s => s.gain > 0)
    .sort((a, b) => b.gain - a.gain)
  return { stages, crafts: rankResourceActions(crafts) }
}

function sources(models: Model[], all: Advice, drops: (main: string) => Outcome[]) {
  // Each outcome retains its identity across Agents so a common drop
  // is valued by its best use rather than the sum of competing uses.
  const totals = new Map<Advice, Map<string, number[]>>()
  for (const a of [all, ...models.map(m => m.advice)]) totals.set(a, new Map())
  const plans = new Set(models.flatMap(({ plan }) => [plan.four, ...plan.two]))
  for (const set of plans) {
    const bySlot = new Map<Advice, number[]>()
    for (const [a, table] of totals) {
      const values: number[] = Array(6).fill(0)
      bySlot.set(a, values)
      table.set(set, values)
    }
    for (const [i, slot] of slots.entries()) {
      for (const main of discMains[slot] ?? []) {
        const users = models.filter(m => eligible(m.plan, set, slot, main))
        if (!users.length) continue
        const q = mainProbability(slot, main)
        const rows = drops(main)
        const max = new Float64Array(rows.length)
        for (const { plan, gain, advice } of users) {
          let value = 0
          for (const [j, row] of rows.entries()) {
            const v = gain(set, slot, points(plan, row.rolls)) * row.p
            value += v
            if (v > (max[j] ?? 0)) max[j] = v
          }
          const values = bySlot.get(advice)
          if (values) values[i] = (values[i] ?? 0) + value * q
        }
        const total = bySlot.get(all)
        if (total) total[i] = (total[i] ?? 0) + max.reduce((a, b) => a + b, 0) * q
      }
    }
  }
  for (const [a, table] of totals) {
    Object.assign(a, rankSources(table))
    a.upgrades.sort(priority)
  }
}

export function analyzeDiscs({ gear, settings, attendant, complete }: DiscRequest): DiscAnalysis {
  const pool = inventory(gear)
  const plans = activePolicies(settings, attendant)
  const allocation = allocate(
    plans,
    pool.filter(p => p.level === 15),
  )
  const drops = dropTable()
  const models = plans.map(plan => agentModel(plan, allocation, drops))
  const result: DiscAnalysis = {
    all: blank(),
    agents: {},
    discard: [],
    outside: [],
    complete,
    approximate: allocation.approximate,
  }
  for (const { plan, advice } of models) {
    result.agents[plan.agent] = advice
    result.all.slots += advice.slots
  }
  for (const piece of pool) {
    if (piece.level < 15) evaluate(piece, models, result)
  }
  sources(models, result.all, drops)
  return result
}
