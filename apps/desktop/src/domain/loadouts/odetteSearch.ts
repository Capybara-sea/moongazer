// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { SLOTS } from "@/domain/good"
import { combine, type Part } from "./damageSearch"
import type { DamageInput, Engine } from "./ysin"

type Gear = Part & { index: number }
export type OdetteSearch = {
  kind: "odette"
  base: Omit<DamageInput, "artifactData">
  slots: Gear[][]
  requiredBonuses: string[]
  minRecharge: number
}
export type RotationModel = {
  rotation: string
  baseAttack: number
  recharge: number
  value: (atk: number, cr: number, cd: number, em: number, ice: number, er: number) => number
}

type Stats = { atk: number; cr: number; cd: number; em: number; ice: number; er: number }
function stats({ main, subs }: Part, base: number): Stats {
  function stat(key: string, divisor = 100) {
    const name = `FIGHT_PROP_${key}`
    return (main.type === name ? main.value : 0) + (subs[name] ?? 0) / divisor
  }
  return {
    atk: stat("ATTACK", 1) + base * stat("ATTACK_PERCENT"),
    cr: stat("CRITICAL"),
    cd: stat("CRITICAL_HURT"),
    em: stat("ELEMENT_MASTERY", 1),
    ice: stat("ICE_ADD_HURT"),
    er: stat("CHARGE_EFFICIENCY"),
  }
}

// Each node represents a nonempty subset of one slot. The maxima may come
// from different pieces. The scales affect splitting order only.
type Group = { max: Stats; spread: number; first: Gear; children?: [Group, Group] }
const scales = { atk: 1, cr: 2000, cd: 1000, em: 1, ice: 500, er: 100 }
const fields = ["atk", "cr", "cd", "em", "ice", "er"] as const
type Entry = { item: Gear; stats: Stats }
function partition(entries: Entry[]): Group {
  const start = entries[0]
  if (!start) throw new Error("empty slot")
  const max = { ...start.stats }
  const min = { ...start.stats }
  let spread = 0
  let split: keyof Stats = "atk"
  for (const k of fields) {
    for (const p of entries) {
      max[k] = Math.max(max[k], p.stats[k])
      min[k] = Math.min(min[k], p.stats[k])
    }
    const range = (max[k] - min[k]) * scales[k]
    if (range > spread) {
      spread = range
      split = k
    }
  }
  const group: Group = { max, spread, first: start.item }
  if (spread > 0 || entries.some(p => p.item.set !== start.item.set)) {
    entries.sort((a, b) => b.stats[split] - a.stats[split])
    const mid = Math.floor(entries.length / 2)
    group.children = [partition(entries.slice(0, mid)), partition(entries.slice(mid))]
  }
  return group
}

// For every possible set bonus, force just enough pieces to activate it.
// The remaining slots are relaxed until the leaf, where the exact bonuses
// and their order must match. Choosing the first two pieces of each pair
// covers even 3+2 builds in the order used by combine().
function patterns({ slots, requiredBonuses }: OdetteSearch, base: number) {
  const sets = new Set(slots.flat().map(item => item.set))
  const groups = slots.map(slot => {
    const entries = slot.map(item => ({ item, stats: stats(item, base) }))
    const bySet = new Map([["", partition(entries)]])
    for (const set of sets) {
      const matches = entries.filter(p => p.item.set === set)
      if (matches.length) bySet.set(set, partition(matches))
    }
    return bySet
  })
  const rows = new Map<string, Group[][]>()
  function add(ids: string[], a = "", maskA = 0, b = "", maskB = 0) {
    if (!requiredBonuses.every(id => ids.includes(id))) return
    const row: Group[] = []
    for (const [i, slot] of groups.entries()) {
      const group = slot.get(maskA & (1 << i) ? a : maskB & (1 << i) ? b : "")
      if (!group) return
      row.push(group)
    }
    const key = ids.join(",")
    const list = rows.get(key) ?? []
    list.push(row)
    rows.set(key, list)
  }
  add([])
  const pairs = SLOTS.flatMap((_, i) =>
    SLOTS.flatMap((_, j) => (j > i ? [{ first: i, mask: (1 << i) | (1 << j) }] : [])),
  )
  for (const a of sets) {
    const id = `2${a}0`
    for (const i of SLOTS.keys()) add([id, `2${a}1`], a, 31 ^ (1 << i))
    for (const left of pairs) {
      add([id], a, left.mask)
      for (const right of pairs) {
        if (left.first >= right.first || (left.mask & right.mask) !== 0) continue
        for (const b of sets) if (a !== b) add([id, `2${b}0`], a, left.mask, b, right.mask)
      }
    }
  }
  return rows
}

type Pattern = { key: string; model: RotationModel; minRecharge: number }
const rechargeTolerance = 1e-9
type Node = { pattern: Pattern; row: Group[]; upper: number }
function bound(pattern: Pattern, row: Group[]): Node | undefined {
  let atk = 0,
    cr = 0,
    cd = 0,
    em = 0,
    ice = 0,
    er = 0
  for (const { max } of row) {
    atk += max.atk
    cr += max.cr
    cd += max.cd
    em += max.em
    ice += max.ice
    er += max.er
  }
  // The relaxed ER maximum includes every remaining slot. Pruning here
  // cannot remove a legal completion, even if its damage ceiling is high.
  if (pattern.model.recharge + 100 * er + rechargeTolerance < pattern.minRecharge) return
  const upper = pattern.model.value(atk, cr, cd, em, ice, er)
  if (!(upper > 0 && Number.isFinite(upper))) throw new Error("invalid damage bound")
  return { pattern, row, upper }
}

function push(heap: Node[], node: Node | undefined) {
  if (!node) return
  let i = heap.length
  while (i > 0) {
    const j = (i - 1) >> 1
    const parent = heap[j]
    if (!parent || parent.upper >= node.upper) break
    heap[i] = parent
    i = j
  }
  heap[i] = node
}
function pop(heap: Node[]) {
  const first = heap[0]
  const last = heap.pop()
  if (!last || !heap.length) return first
  let i = 0
  while (true) {
    const left = 2 * i + 1
    const j = (heap[left + 1]?.upper ?? 0) > (heap[left]?.upper ?? 0) ? left + 1 : left
    const child = heap[j]
    if (!child || last.upper >= child.upper) break
    heap[i] = child
    i = j
  }
  heap[i] = last
  return first
}

// Maximizing A*: the optimistic completion value is the priority. Each split
// partitions one slot, so no unvisited build can beat the largest open bound.
export async function searchOdette(
  search: OdetteSearch,
  engine: Pick<Engine, "odetteModel" | "evaluate">,
) {
  const { slots, minRecharge } = search
  if (slots.length !== 5 || slots.some(slot => !slot.length)) return
  const first = await engine.odetteModel({ ...search.base, rotation: undefined }, [])
  if (!first) return
  const base = { ...search.base, rotation: first.rotation }
  const heap: Node[] = []
  const groups = patterns(search, first.baseAttack)
  for (const [key, rows] of groups) {
    const model = key ? await engine.odetteModel(base, key.split(",")) : first
    if (
      !model ||
      model.rotation !== base.rotation ||
      model.baseAttack !== first.baseAttack ||
      !Number.isFinite(model.recharge)
    )
      return
    const pattern = { key, model, minRecharge }
    for (const row of rows) push(heap, bound(pattern, row))
  }
  let best = 0
  let winner: Gear[] = []
  let expanded = 0
  const tolerance = 1e-10
  while (heap.length) {
    const node = pop(heap)
    if (!node || node.upper * (1 + tolerance) < best) break
    expanded++
    const { row, pattern } = node
    let index = -1
    let widest = -1
    for (const [i, group] of row.entries()) {
      if (group.children && group.spread > widest) {
        index = i
        widest = group.spread
      }
    }
    const children = row[index]?.children
    if (children) {
      for (const child of children) {
        const next = row.slice()
        next[index] = child
        push(heap, bound(pattern, next))
      }
      continue
    }
    const pieces = row.map(g => g.first)
    const artifactData = combine(pieces)
    if (artifactData.activeSetIds.join(",") !== pattern.key) continue
    const check = await engine.evaluate({ ...base, artifactData })
    if (
      !check ||
      check.rotation !== base.rotation ||
      !Number.isFinite(check.recharge) ||
      check.recharge + rechargeTolerance < minRecharge ||
      !Number.isFinite(check.expected) ||
      Math.abs(check.expected - node.upper) > node.upper * tolerance
    )
      return
    if (check.expected > best) {
      best = check.expected
      winner = pieces
    }
  }
  return {
    indices: winner.map(p => p.index),
    infeasible: winner.length ? undefined : groups.size ? "recharge" : "sets",
    rotation: base.rotation,
    total: slots.reduce((n, slot) => n * slot.length, 1),
    expanded,
  }
}
