// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Artifact, SlotKey } from "@/domain/good"
import { equipped } from "./optimize"
import { profileFor, type Settings, suitableMain } from "./profiles"
import { pieceScore } from "./score"

export type Companion = { index: number; slot: SlotKey; delta: number }
type Choice = { index: number; score: number }

export function enhancementSet(
  artifacts: Artifact[],
  character: string,
  settings: Settings,
  borrow = false,
) {
  const profile = profileFor(character, settings)
  const worn = new Map(equipped(artifacts, character).map(item => [item.slotKey, item]))
  const current = [...worn.values()]
  const active = current.find(p => current.filter(q => q.setKey === p.setKey).length >= 4)
  if (!settings.overrides[character] && active) profile.sets = [active.setKey]
  const { sets, weights } = profile
  const main = sets.length === 1 && active?.setKey === sets[0] ? sets[0] : undefined
  const free = main && current.find(p => p.setKey !== main)

  // Only a finished piece can move the off-set slot without requiring a
  // second investment. Compare it with the best option already usable there.
  function partners() {
    const on = new Map<SlotKey, Choice>()
    const off = new Map<SlotKey, Choice>()
    for (const [index, item] of artifacts.entries()) {
      if (item.rarity !== 5 || item.level !== 20 || (item.location && !borrow)) continue
      if (!suitableMain(item, profile)) continue
      const slot = item.slotKey
      const choices = item.setKey === main ? on : off
      const score = pieceScore(item, weights)
      if (score > (choices.get(slot)?.score ?? -Infinity)) choices.set(slot, { index, score })
    }
    let restore: Companion | undefined
    let release: Companion | undefined
    for (const item of current) {
      const slot = item.slotKey
      const same = on.get(slot)
      const other = off.get(slot)
      const score = pieceScore(item, weights)
      if (item === free && same) {
        const delta = same.score - Math.max(score, other?.score ?? 0, same.score)
        restore = { index: same.index, slot, delta }
      } else if (item !== free && other) {
        const delta = other.score - Math.max(score, same?.score ?? 0)
        if (delta > (release?.delta ?? 0)) release = { index: other.index, slot, delta }
      }
    }
    return { restore, release }
  }

  let swaps: ReturnType<typeof partners> | undefined
  function companion(piece: Artifact) {
    if (!free) return
    const takesFreeSlot = piece.slotKey === free.slotKey
    const onSet = piece.setKey === main
    if (takesFreeSlot !== onSet) return
    swaps ??= partners()
    return takesFreeSlot ? swaps.release : swaps.restore
  }

  function fits(piece: Artifact) {
    if (!sets.length) return true
    if (free && piece.slotKey !== free.slotKey && piece.setKey !== main) return !!companion(piece)
    const required = sets.length === 1 ? 4 : 2
    let missing = 0
    for (const key of sets) {
      let count = Number(piece.setKey === key)
      for (const [slot, item] of worn) if (slot !== piece.slotKey && item.setKey === key) count++
      missing += Math.max(0, required - count)
    }
    return missing <= 4 - worn.size + Number(worn.has(piece.slotKey))
  }
  return { profile, fits, companion, borrow }
}
