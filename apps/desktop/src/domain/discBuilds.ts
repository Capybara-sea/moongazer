// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Rolls, slots } from "./discDrops"
import { budget, eligible, type Points, type Policy, pairAdjustment, points } from "./discPolicy"

export type InventoryDisc = {
  index: number
  set: string
  slot: string
  main: string
  level: number
  owner: string | null
  locked: boolean
  rolls: Rolls
}

type State = Points & { pieces: number[] }
type Build = { value: number; pieces: number[] }
type Support = { value: number; space: number; filled: number }
const empty: State = { pieces: [], crit: 0, other: 0 }

function combine(previous: State[], choices: State[], limit: number) {
  if (!choices.length) return previous
  const best = new Map<number, State>()
  for (const head of previous)
    for (const part of choices) {
      const crit = Math.min(limit, head.crit + part.crit)
      const other = head.other + part.other
      const key = Number.isFinite(limit) ? crit : 0
      const old = best.get(key)
      if (!old || crit + other > old.crit + old.other) {
        best.set(key, { crit, other, pieces: head.pieces.concat(part.pieces) })
      }
    }
  return [...best.values()]
}

const splits = slots.flatMap((a, i) => slots.slice(i + 1).map(b => [a, b]))

// A missing slot contributes zero until filled. Such a build is reported
// as partial. The two secondary slots always require the very same set.
function solve(plan: Policy, pool: InventoryDisc[], excluded: Set<number>, supports = false) {
  const groups = new Map<string, State[]>()
  for (const piece of pool) {
    if (
      excluded.has(piece.index) ||
      piece.level !== 15 ||
      (piece.owner && piece.owner !== plan.agent) ||
      !eligible(plan, piece.set, piece.slot, piece.main)
    )
      continue
    const key = `${piece.set}/${piece.slot}`
    const list = groups.get(key) ?? []
    list.push({ ...points(plan, piece.rolls), pieces: [piece.index] })
    groups.set(key, list)
  }
  const best: Build = { value: -Infinity, pieces: [] }
  const tables = new Map<string, Support[]>()
  for (const pair of plan.two) {
    const cap = budget(plan, pair)
    const adjustment = pairAdjustment(plan, pair)
    for (const split of splits) {
      const required = slots.map(s => `${split.includes(s) ? pair : plan.four}/${s}`)
      for (let out = -1; out < (supports ? 6 : 0); out++) {
        let states = [empty]
        for (const [i, key] of required.entries()) {
          if (out !== i) states = combine(states, groups.get(key) ?? [], cap)
        }
        const target = required[out]
        if (target) {
          const entries = tables.get(target) ?? []
          for (const s of states) {
            entries.push({
              value: s.crit + s.other + adjustment,
              space: cap - s.crit,
              filled: s.pieces.length + 1,
            })
          }
          tables.set(target, entries)
        } else {
          for (const s of states) {
            const value = s.crit + s.other + adjustment
            if (
              s.pieces.length > best.pieces.length ||
              (s.pieces.length === best.pieces.length && value > best.value)
            ) {
              best.value = value
              best.pieces = s.pieces
            }
          }
        }
      }
    }
  }
  // A new disc can change the two-piece set and the position of both pieces.
  // Only the room below the cap depends on the incoming CRIT rolls.
  const cached = new Map<string, Map<number, number>>()
  function gain(set: string, slot: string, v: Points) {
    const group = `${set}/${slot}`
    const cache = cached.get(group) ?? new Map<number, number>()
    let base = cache.get(v.crit)
    if (base === undefined) {
      base = -Infinity
      for (const row of tables.get(group) ?? []) {
        if (row.filled < best.pieces.length) continue
        base = Math.max(base, row.value + Math.min(row.space, v.crit) - best.value)
      }
      cache.set(v.crit, base)
      cached.set(group, cache)
    }
    return (Math.max(0, base + v.other) * plan.scale) / 1000
  }
  return { best, gain }
}

// Resolve contention for a free +15 piece by branching on which Agent
// gives it up. Independent optima bound the total left in each branch.
export function allocate(plans: Policy[], pool: InventoryDisc[]) {
  const ranked = plans.toSorted((a, b) => b.scale - a.scale)
  const blocked = new Set<number>()
  const assigned = new Map<string, Build>()
  let value = 0
  for (const plan of ranked) {
    const { best } = solve(plan, pool, blocked)
    assigned.set(plan.agent, best)
    value += plan.scale * (best.pieces.length * 100000 + best.value)
    for (const i of best.pieces) blocked.add(i)
  }
  const restrictions = new Map(ranked.map(plan => [plan, new Set<number>()]))
  let remaining = 1500
  function search() {
    if (--remaining < 0) return
    let total = 0
    const choices = new Map<string, Build>()
    const used = new Map<number, Policy>()
    let clash: { index: number; first: Policy; second: Policy } | undefined
    for (const plan of ranked) {
      const { best } = solve(plan, pool, restrictions.get(plan) ?? new Set())
      // As in solve(), fill missing positions before optimizing individual rolls.
      total += (best.pieces.length * 100000 + best.value) * plan.scale
      choices.set(plan.agent, best)
      for (const index of best.pieces) {
        const first = used.get(index)
        if (first && !clash) clash = { index, first, second: plan }
        used.set(index, plan)
      }
    }
    if (total <= value + 1e-7) return
    if (!clash) {
      value = total
      for (const [id, b] of choices) assigned.set(id, b)
      return
    }
    for (const p of [clash.second, clash.first]) {
      restrictions.get(p)?.add(clash.index)
      search()
      restrictions.get(p)?.delete(clash.index)
    }
  }
  search()
  function compare(plan: Policy) {
    const reserved = new Set<number>()
    for (const [agent, build] of assigned)
      if (agent !== plan.agent) {
        for (const i of build.pieces) reserved.add(i)
      }
    return solve(plan, pool, reserved, true)
  }
  return { compare, approximate: remaining < 0 }
}
