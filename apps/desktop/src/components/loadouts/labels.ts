// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatStat } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { presetFor } from "@/domain/loadouts/profiles"
import { type ArtifactChange, rollChanges } from "@/domain/loadouts/radar"
import { lookup, statName } from "@/domain/names"
import { lang, text } from "@/i18n"
import { navigate } from "@/lib/route"
import { type LoadoutView, type Objective, useLoadoutStore } from "@/stores/loadoutStore"

export function pieceId(piece: Artifact, inventory: readonly Artifact[]) {
  return piece.guid ?? `@${inventory.indexOf(piece)}`
}
export function goTo(view: LoadoutView, character: string, piece?: Artifact) {
  useLoadoutStore
    .getState()
    .filter({ view, character, focus: piece && { item: piece.guid ?? piece } })
  navigate("loadouts")
}
export function analyzePiece(piece: Artifact, reference?: string) {
  // An import without game ids can identify a piece only within this snapshot.
  const { filter, character } = useLoadoutStore.getState()
  filter({
    view: "radar",
    character: reference ?? character,
    focus: { item: piece.guid ?? piece, reference },
  })
  navigate("loadouts")
}
export function statLabel(key: string) {
  return statName(key) + (["hp_", "atk_", "def_"].includes(key) ? "%" : "")
}

export function setLabel(pieces: Artifact[]) {
  const sets = new Map<string, number>()
  for (const p of pieces) sets.set(p.setKey, (sets.get(p.setKey) ?? 0) + 1)
  const bonuses = [...sets].flatMap(([key, count]) =>
    count >= 2 ? [`${lookup("artifactSets", key).name} ×${count >= 4 ? 4 : 2}`] : [],
  )
  return bonuses.join(" + ") || text.loadouts.noBonus
}

export function rollLabels(piece: Artifact, change: ArtifactChange) {
  return rollChanges(piece, change).map(
    ({ key, value }) => `${statName(key)} ${value > 0 ? "+" : ""}${formatStat(key, value)}`,
  )
}

export function rotationLabel(character: string, rotation: string) {
  const index = presetFor(character)?.rotations.indexOf(rotation) ?? -1
  if (index < 0) return text.loadouts.automatic
  return lang === "zh"
    ? rotation.replace(/^\d+([-_]\d+)?_[^_]+_/, "")
    : text.loadouts.rotationNumber(index + 1)
}
export function diff(n: number, digits = 1) {
  return (n > 0 ? "+" : "") + n.toFixed(digits)
}
export function percent(n: number) {
  if (n > 0 && n < 0.001) return "<0.1%"
  if (n > 0.999 && n < 1 - 1e-12) return ">99.9%"
  return `${(100 * n).toFixed(1)}%`
}

export function review(character: string, pieces: Artifact[], source: "team" | Objective) {
  useLoadoutStore.getState().filter({ review: { character, pieces, source } })
  goTo("apply", character)
}
