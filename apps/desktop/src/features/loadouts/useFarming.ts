// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { useAnalysis } from "@/components/loadouts/useAnalysis"
import { SLOTS } from "@/domain/good"
import type { EnhancementInput } from "@/domain/loadouts/enhancement"
import { equipped } from "@/domain/loadouts/optimize"
import { catalog, MAINS, matchesMain, presetFor, profileFor } from "@/domain/loadouts/profiles"
import { type Study, ysinPiece, ysinWeights } from "@/domain/loadouts/ysin"
import { text } from "@/i18n"
import type { FarmingDisplay } from "@/lib/backend/enhancement"

const t = text.loadouts

// Ysin's showcase selects the unit before rounding the unrounded drop count.
export function farmingTime(drops: number | null, total = false) {
  if (!drops || !Number.isFinite(drops) || drops < 0) return "—"
  const days = drops / 10
  const round = (n: number) => Math.round(n * 10) / 10
  if (days < 30) return t.farmDays(round(days))
  if (days < 365) return t.farmMonths(round(days / 30))
  // The inverse search in getTotalRarity stops at two million drops.
  return (total && drops >= 2_000_000 ? "≥ " : "") + t.farmYears(round(days / 365))
}

export function farmingInput(
  { artifacts, settings }: EnhancementInput,
  character: string,
): Extract<Study, { kind: "farming" }> | undefined {
  if (!catalog || (!presetFor(character) && !settings.overrides[character])) return
  const profile = profileFor(character, settings)
  const weights = ysinWeights(profile.weights)
  if (!Object.keys(weights).length) return
  const worn = equipped(artifacts, character)
  const pieces = SLOTS.map(slot => {
    const matches = worn.filter(p => p.slotKey === slot)
    const piece = matches[0]
    if (matches.length !== 1 || !piece || piece.rarity !== 5 || !piece.substats.length) return null
    // Build search filters never exclude an equipped main stat from this estimate.
    const valid =
      slot === "flower" || slot === "plume"
        ? matchesMain(piece, profile)
        : MAINS[slot].includes(piece.mainStatKey)
    if (!valid) return null
    const item = ysinPiece(piece)
    return Object.keys(item.subStats).length === piece.substats.length ? item : null
  })
  return { kind: "farming", pieces, weights }
}

export function useFarming(data: EnhancementInput, character?: string): FarmingDisplay | undefined {
  const input = useMemo(
    () => (character ? farmingInput(data, character) : undefined),
    [data, character],
  )
  const available = input?.pieces.some(Boolean)
  const answer = useAnalysis(available ? input : undefined)
  if (!character) return
  if (answer?.kind === "farming") {
    return {
      slots: answer.slots.map(n => farmingTime(n)),
      total: input?.pieces.every(Boolean) ? farmingTime(answer.total, true) : t.farmMissing,
    }
  }
  const total = !input
    ? t.farmUnavailable
    : !available
      ? t.farmMissing
      : answer
        ? t.calcFailed
        : t.calculating
  return { slots: SLOTS.map(() => "—"), total }
}
