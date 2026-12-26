// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Candidate } from "./damageSearch"

type Pick = { piece: Candidate; damage: number }

// Start with a measured marginal value for every piece. One-slot changes
// alone cannot activate a different four-piece bonus or two new pairs.
export async function compareSets(
  slots: Candidate[][],
  start: Candidate[],
  measure: (row: Candidate[]) => Promise<number>,
) {
  const groups: Map<string, Pick>[] = []
  const free: Pick[] = []
  for (const [i, slot] of slots.entries()) {
    const bySet = new Map<string, Pick>()
    let best: Pick | undefined
    for (const piece of slot) {
      const damage = await measure(start.with(i, piece))
      if (damage > (bySet.get(piece.set)?.damage ?? -1)) bySet.set(piece.set, { piece, damage })
      if (!best || damage > best.damage) best = { piece, damage }
    }
    if (!best) return
    free.push(best)
    groups.push(bySet)
  }
  const loose = free.map(p => p.piece)
  await measure(loose)
  const ranked = groups.map(group => [...group.values()].sort((a, b) => b.damage - a.damage))
  const sets = new Set(slots.flat().map(p => p.set))
  const pairs: { set: string; picks: Pick[]; mask: number; gain: number }[] = []
  for (const set of sets) {
    const picks = groups.map(items => items.get(set))
    const all = picks.filter(p => !!p)
    if (all.length === 5) await measure(all.map(p => p.piece))
    for (const [i, first] of picks.entries()) {
      // Test every possible off-set slot.
      const spare = ranked[i]?.find(p => p.piece.set !== set)
      const four = picks.map((p, j) => (i === j ? spare : p)).filter(p => !!p)
      if (four.length === 5) await measure(four.map(p => p.piece))
      if (!first) continue
      for (let j = i + 1; j < picks.length; j++) {
        const next = picks[j]
        if (!next) continue
        const gain = first.damage + next.damage - (free[i]?.damage ?? 0) - (free[j]?.damage ?? 0)
        pairs.push({ set, picks: [first, next], mask: (1 << i) | (1 << j), gain })
      }
    }
  }

  // Compare each reachable pair of bonuses without evaluating every
  // permutation in the quick pass. The full pass below has no shortlist.
  const starts = new Map<string, { picks: Pick[]; gain: number }>()
  for (const [i, a] of pairs.entries()) {
    const single = loose.map(
      piece => a.picks.find(p => p.piece.slot === piece.slot)?.piece ?? piece,
    )
    await measure(single)
    for (let j = i + 1; j < pairs.length; j++) {
      const b = pairs[j]
      if (!b || a.set === b.set || (a.mask & b.mask) !== 0) continue
      const key = `${a.set}/${b.set}`
      const gain = a.gain + b.gain
      if (gain > (starts.get(key)?.gain ?? -Infinity))
        starts.set(key, { picks: [...a.picks, ...b.picks], gain })
    }
  }
  for (const { picks } of starts.values()) {
    const row = loose.map(piece => picks.find(p => p.piece.slot === piece.slot)?.piece ?? piece)
    await measure(row)
  }
}

// Stream the Cartesian product. Starting with the quick winner makes it
// possible to stop a long verification without losing that result.
export async function enumerateBuilds(
  slots: Candidate[][],
  first: number[],
  measure: (row: Candidate[]) => Promise<number>,
) {
  const ordered = slots.map((slot, i) => {
    const start = slot.find(p => p.index === first[i])
    return start ? [start, ...slot.filter(p => p !== start)] : slot
  })
  const positions = ordered.map(() => 0)
  while (true) {
    const row = ordered.map((slot, i) => slot[positions[i] ?? 0]).filter(p => !!p)
    if (row.length !== 5) return
    await measure(row)
    let i = 0
    for (; i < ordered.length; i++) {
      const next = (positions[i] ?? 0) + 1
      if (next < (ordered[i]?.length ?? 0)) {
        positions[i] = next
        break
      }
      positions[i] = 0
    }
    if (i === ordered.length) return
  }
}
