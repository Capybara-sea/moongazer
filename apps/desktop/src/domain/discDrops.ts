// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { discMains, subWeights } from "./discScore"

// One S-Rank draw conditional on the set. Each source lists the two sets
// it actually drops. Their names are resolved through the game catalog.
export const discStages = [
  ["31600", "32300"],
  ["31400", "32600"],
  ["31200", "32400"],
  ["31000", "31500"],
  ["31100", "32200"],
  ["31300", "32500"],
  ["31800", "31900"],
  ["32700", "32800"],
  ["32900", "33000"],
  ["33100", "33200"],
  ["33300", "33400"],
  ["33500", "33600"],
  ["33700", "33800"],
  ["33900", "34000"],
  ["34100", "34200"],
  ["34300", "34400"],
] as const

export const slots = ["1", "2", "3", "4", "5", "6"]
const positions = [0, 173, 177, 165, 166, 161, 158]
const common = { hp_: 21, def_: 21, atk_: 18 }
const mainWeights: Record<string, Record<string, number>> = {
  "4": { ...common, crit_: 12, crit_dmg_: 12, anomProf: 15 },
  "5": { ...common, pen_: 9 },
  "6": { ...common, enerRegen_: 9, anomMas_: 15, impact_: 15 },
}
export function slotProbability(slot: string) {
  return (positions[Number(slot)] ?? 0) / 1000
}

export function mainProbability(slot: string, main: string) {
  const mains = discMains[slot] ?? []
  if (!mains.includes(main)) return 0
  if (mains.length === 1) return 1
  const weight = (key: string) => mainWeights[slot]?.[key] ?? 6
  return weight(main) / mains.reduce((sum, key) => sum + weight(key), 0)
}

export type Rolls = Readonly<Record<string, number>>
export type Outcome = { rolls: Rolls; p: number }

const pool = Object.keys(subWeights)
function choices(main: string, known: Rolls) {
  const keys = pool.filter(key => key !== main && !Object.hasOwn(known, key))
  const total = keys.reduce((s, k) => s + (subWeights[k] ?? 0), 0)
  return keys.map(key => ({ key, p: (subWeights[key] ?? 0) / total }))
}

// Four upgrade targets give at most 56 distinct count vectors for five rolls.
const patterns = new Map<number, { counts: number[]; p: number }[]>()
function boosts(remaining: number) {
  const cached = patterns.get(remaining)
  if (cached) return cached
  const rows: { counts: number[]; p: number }[] = []
  function next(left: number, counts: number[], p: number) {
    if (counts.length === 3) {
      rows.push({ counts: [...counts, left], p })
      return
    }
    let ways = 1
    for (let i = 0; i <= left; i++) {
      next(left - i, [...counts, i], p * ways)
      ways = (ways * (left - i)) / (i + 1)
    }
  }
  next(remaining, [], 0.25 ** remaining)
  patterns.set(remaining, rows)
  return rows
}

function complete(out: Outcome[], base: Rolls, remaining: number, mass: number) {
  const keys = Object.keys(base)
  for (const { counts, p } of boosts(remaining)) {
    const rolls = { ...base }
    for (let i = 0; i < 4; i++) {
      const key = keys[i]
      if (key) rolls[key] = (base[key] ?? 0) + (counts[i] ?? 0)
    }
    out.push({ rolls, p: mass * p })
  }
}

export function finishDisc(main: string, current: Rolls, level: number): Outcome[] {
  const remaining = 5 - Math.floor(level / 3)
  const out: Outcome[] = []
  if (Object.keys(current).length === 4) complete(out, current, remaining, 1)
  else if (Object.keys(current).length === 3 && remaining > 0) {
    for (const { key, p } of choices(main, current))
      complete(out, { ...current, [key]: 1 }, remaining - 1, p)
  }
  return out
}

// Integrate over all draw orders. Both starts draw four distinct lines
// before the first repeat, with either four or five repeats left at +15.
export function dropTable() {
  const tables = new Map<string, Outcome[]>()
  return function drops(main: string): Outcome[] {
    const block = pool.includes(main) ? main : ""
    const saved = tables.get(block)
    if (saved) return saved
    let groups = new Map<number, Outcome>([[0, { rolls: {}, p: 1 }]])
    for (let i = 0; i < 4; i++) {
      const next = new Map<number, Outcome>()
      for (const [mask, group] of groups) {
        for (const { key, p } of choices(block, group.rolls)) {
          const bit = mask | (1 << pool.indexOf(key))
          const prev = next.get(bit)
          if (prev) prev.p += group.p * p
          else next.set(bit, { rolls: { ...group.rolls, [key]: 1 }, p: group.p * p })
        }
      }
      groups = next
    }
    const out: Outcome[] = []
    for (const { rolls, p } of groups.values()) {
      complete(out, rolls, 4, p * 0.8)
      complete(out, rolls, 5, p * 0.2)
    }
    tables.set(block, out)
    return out
  }
}
