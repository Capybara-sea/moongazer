// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { wielderKey } from "@/domain/builds"
import { type Artifact, SLOTS, type SlotKey } from "@/domain/good"
import { matchesMain, type Profile, scoreMain } from "./profiles"
import { rankedScore } from "./score"

export type Search = {
  borrow: boolean
  maxLevel: boolean
}

export function equipped(pieces: readonly Artifact[], key: string) {
  return pieces.filter(piece => piece.location === wielderKey(key))
}

export function canUse(piece: Artifact, owners: Set<string>, options: Search) {
  return (
    piece.rarity >= 4 &&
    piece.rarity <= 5 &&
    (!options.maxLevel || piece.level === piece.rarity * 4) &&
    (options.borrow || !piece.location || owners.has(piece.location))
  )
}

export function fitsSet(pieces: readonly Artifact[], profile: Profile) {
  return profile.sets.every(
    key => pieces.filter(p => p.setKey === key).length >= (profile.sets.length === 1 ? 4 : 2),
  )
}

/** Count distinct slots. Several flowers from the same set can fill only one. */
export function missingRequirements(
  inventory: readonly Artifact[],
  team: Profile[],
  options: Search,
) {
  const owners = new Set(team.map(p => wielderKey(p.key)))
  const usable = inventory.filter(piece => canUse(piece, owners, options))
  return team.map(profile => {
    const eligible = usable.filter(piece => matchesMain(piece, profile))
    const missing = SLOTS.filter(slot => !eligible.some(piece => piece.slotKey === slot))
    const required = profile.sets.length === 1 ? 4 : 2
    const sets = profile.sets.flatMap(key => {
      const slots = new Set(eligible.filter(p => p.setKey === key).map(p => p.slotKey))
      return slots.size < required ? [{ key, available: slots.size, required }] : []
    })
    const covered = new Set(
      eligible.filter(p => profile.sets.includes(p.setKey)).map(p => p.slotKey),
    )
    const overlap = profile.sets.length === 2 && !sets.length && covered.size < 4
    return { profile, missing, sets, overlap }
  })
}

type Rank = { fallback: number; score: number; kept: number }
type Picked = Rank & { piece: Artifact; group: number }
type Row = Rank & { picks: Picked[] }

// Minimize the number of fallback mains before comparing the unchanged Ysin scores.
function better(a: Rank, b: Rank) {
  if (a.fallback !== b.fallback) return a.fallback < b.fallback
  return a.score > b.score + 1e-8 || (Math.abs(a.score - b.score) < 1e-8 && a.kept > b.kept)
}

/** Within one set and slot, at most N - 1 better choices can be taken by the other players. */
function shortlist(pool: Artifact[], profile: Profile, limit: number) {
  const bySet = new Map<number, Picked[]>()
  const owner = wielderKey(profile.key)
  for (const piece of pool) {
    const fit = scoreMain(piece, profile)
    if (fit === "excluded") continue
    const group = profile.sets.indexOf(piece.setKey)
    const row = {
      piece,
      group,
      fallback: Number(fit === "fallback"),
      score: rankedScore(piece, profile),
      kept: Number(piece.location === owner),
    }
    const list = bySet.get(group) ?? []
    const index = list.findIndex(item => better(row, item))
    list.splice(index === -1 ? list.length : index, 0, row)
    if (list.length > limit) list.pop()
    bySet.set(group, list)
  }
  return [...bySet.values()].flat()
}

function slotRows(pool: Artifact[], team: Profile[]) {
  const lists = team.map(member => shortlist(pool, member, team.length))
  const best = new Map<number, Row>()
  const picks: Picked[] = []
  function visit(code: number, fallback: number, score: number, kept: number) {
    const list = lists[picks.length]
    if (!list) {
      const previous = best.get(code)
      if (!previous || better({ fallback, score, kept }, previous))
        best.set(code, { picks: [...picks], fallback, score, kept })
      return
    }
    for (const option of list) {
      if (picks.some(other => other.piece === option.piece)) continue
      picks.push(option)
      visit(
        code * 3 + option.group + 1,
        fallback + option.fallback,
        score + option.score,
        kept + option.kept,
      )
      picks.pop()
    }
  }
  visit(0, 0, 0, 0)
  return [...best.values()]
}

type Plan = Rank & { previous?: Plan; row?: Row; need: number[] }

/** Dynamic programming over the five slots. Each state is the remaining set requirements
 * of all members. Once past a slot none of its pieces can appear in a later slot. */
export function optimize(inventory: readonly Artifact[], team: Profile[], options: Search) {
  const owners = new Set(team.map(p => wielderKey(p.key)))
  if (!team.length || team.length > 4 || owners.size !== team.length) return
  const pool = inventory.filter(piece => canUse(piece, owners, options))
  const initial = team.flatMap(member =>
    member.sets.length === 2 ? [2, 2] : [member.sets.length ? 4 : 0, 0],
  )
  let plans = new Map<number, Plan>([[0, { need: initial, fallback: 0, score: 0, kept: 0 }]])
  for (const [i, slot] of SLOTS.entries()) {
    const rows = slotRows(
      pool.filter(piece => piece.slotKey === slot),
      team,
    )
    const next = new Map<number, Plan>()
    for (const plan of plans.values()) {
      for (const row of rows) {
        const need = [...plan.need]
        let possible = true
        let code = 0
        for (const [j, pick] of row.picks.entries()) {
          const index = j * 2 + pick.group
          if (pick.group !== -1 && need[index]) need[index]--
          const first = need[j * 2] ?? 0
          const second = need[j * 2 + 1] ?? 0
          if (first + second > SLOTS.length - i - 1) {
            possible = false
            break
          }
          code = code * 15 + first * 3 + second
        }
        if (!possible) continue
        const fallback = plan.fallback + row.fallback
        const score = plan.score + row.score
        const kept = plan.kept + row.kept
        const previous = next.get(code)
        if (!previous || better({ fallback, score, kept }, previous))
          next.set(code, { previous: plan, row, need, fallback, score, kept })
      }
    }
    if (!next.size) return
    plans = next
  }
  let best = plans.get(0)
  if (!best) return
  const result = team.map((): Artifact[] => [])
  while (best?.row) {
    for (const [i, { piece }] of best.row.picks.entries()) result[i]?.unshift(piece)
    best = best.previous
  }
  return result
}

/** Other four slots stay fixed, so an apparent gain that breaks the desired set is excluded. */
export function replacementPieces(
  inventory: readonly Artifact[],
  build: readonly Artifact[],
  profile: Profile,
  slot: SlotKey,
  options: Search,
) {
  const fixed = build.filter(piece => piece.slotKey !== slot)
  const owners = new Set([wielderKey(profile.key)])
  return inventory.filter(
    piece =>
      piece.slotKey === slot &&
      !build.includes(piece) &&
      matchesMain(piece, profile) &&
      canUse(piece, owners, options) &&
      fitsSet([...fixed, piece], profile),
  )
}

export function alternatives(
  inventory: readonly Artifact[],
  build: readonly Artifact[],
  profile: Profile,
  slot: SlotKey,
  options: Search,
) {
  return replacementPieces(inventory, build, profile, slot, options)
    .map(piece => ({
      piece,
      score: rankedScore(piece, profile),
      fallback: scoreMain(piece, profile) === "fallback",
    }))
    .sort((a, b) => Number(a.fallback) - Number(b.fallback) || b.score - a.score)
}

/** A switch of owner is expected while applying a team plan. A changed or
 * consumed piece invalidates the plan instead of silently substituting one. */
export function resolvePlan(inventory: Artifact[], plan: Artifact[]) {
  const resolved: Artifact[] = []
  for (const item of plan) {
    const piece = item.guid
      ? inventory.find(p => item.guid === p.guid)
      : inventory.find(p => p === item)
    if (
      !piece ||
      piece.slotKey !== item.slotKey ||
      piece.setKey !== item.setKey ||
      piece.rarity !== item.rarity ||
      piece.level !== item.level ||
      piece.mainStatKey !== item.mainStatKey ||
      piece.rolls !== item.rolls ||
      JSON.stringify(piece.substats) !== JSON.stringify(item.substats)
    )
      return
    resolved.push(piece)
  }
  if (resolved.length === 5 && new Set(resolved.map(p => p.slotKey)).size === 5) return resolved
}
