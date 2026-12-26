// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { percent, rollLabels } from "@/components/loadouts/labels"
import { formatStat, mainStatValue } from "@/domain/builds"
import { type Artifact, SLOTS } from "@/domain/good"
import {
  enhancementSet,
  type Focus,
  type Projection,
  selectUpgrade,
  slotGains,
  type Upgrade,
  unrankedProjection,
} from "@/domain/loadouts/enhancement"
import { equipped } from "@/domain/loadouts/optimize"
import { profileFor, type Settings, type Weights } from "@/domain/loadouts/profiles"
import type { ArtifactChange } from "@/domain/loadouts/radar"
import { expectedScore, pieceScore } from "@/domain/loadouts/score"
import type { EnhancementProgress } from "@/domain/loadouts/upgradeTracker"
import { artifactIcon, lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import type {
  ArtifactPopup,
  EquippedSlot,
  OverlayCard,
  OverlayScores,
  OverlaySelection,
} from "@/lib/backend/enhancement"
import { type Salvage, salvageCard } from "./salvageCard"
import { companionLabel, referenceLabel, upgradeCard, type upgradeComparison } from "./upgradeCard"

const t = text.loadouts

export function overlayFrame(
  card: OverlayCard | null,
  popup: ArtifactPopup | undefined,
  live: boolean,
): OverlayCard | null {
  if (card) return { ...card, popup }
  if (!popup) return null
  return {
    popupOnly: true,
    popup,
    live,
    matched: false,
    title: "",
    scope: "",
    headline: "",
    main: "",
    stats: [],
    current: "",
    expected: "",
    gain: "",
    chance: "",
    reference: "",
    note: "",
  }
}

type Options = {
  rows: Upgrade[] | undefined
  artifacts: Artifact[]
  settings: Settings
  borrow: boolean
  live: boolean
  focus: Focus
  pinned: string
  recent?: ArtifactChange
  failed: boolean
  verified?: boolean
  selection?: "verified" | "preview"
  farming?: OverlayCard["farming"]
  progress?: EnhancementProgress
  comparison?: ReturnType<typeof upgradeComparison>
  salvage?: Salvage
}

function amount(n: number, prefix = "") {
  return n < 0.05 ? "<0.1" : prefix + n.toFixed(1)
}

function gain(n: number | undefined) {
  if (n === undefined) return "—"
  if (n <= 1e-8) return "0"
  return amount(n, "+")
}

export function obtainedNote(
  artifacts: Artifact[],
  change: ArtifactChange | undefined,
  now: number,
) {
  if (change?.kind !== "obtained" || now < change.at || now - change.at >= 5000) return
  const piece = artifacts.find(p => p.guid === change.guid)
  if (!piece) return
  return [
    t.obtained,
    lookup("artifactSets", piece.setKey).name,
    text.game.slots[piece.slotKey],
  ].join(" · ")
}

function equipment(
  { rows, artifacts, focus }: Options,
  character: string,
  weights: Weights,
): EquippedSlot[] {
  const worn = equipped(artifacts, character)
  const gains = slotGains(rows ?? [], character)
  const highest = Math.max(0, ...gains.values())
  return SLOTS.map(slot => {
    const matches = worn.filter(p => p.slotKey === slot)
    const piece = matches.length === 1 ? matches[0] : undefined
    const best = gains.get(slot)
    return {
      name: piece ? lookup("artifactSets", piece.setKey).name : matches.length ? "—" : t.empty,
      icon: piece && artifactIcon(piece.setKey, slot),
      rarity: piece?.rarity ?? 0,
      level: piece ? `+${piece.level}` : "",
      score: piece ? pieceScore(piece, weights).toFixed(1) : "—",
      gain: gain(best),
      active: focus.slot === slot,
      highest: best !== undefined && best > 0 && highest - best < 1e-8,
    }
  })
}

function scores(row: Projection): OverlayScores {
  const comparison = row.baseline !== "none"
  return {
    current: row.current.toFixed(1),
    expected: row.expected.toFixed(1),
    gain: gain(comparison ? row.gain : undefined),
    chance: comparison ? percent(row.chance) : "—",
    reference: comparison ? referenceLabel(row) : t.noCurrent,
  }
}

function selectionDisplay(
  { rows, artifacts, borrow, selection, settings }: Options,
  piece: Artifact,
  character: string,
  weights: Weights,
  selected?: Upgrade,
  best?: Upgrade,
): OverlaySelection {
  const preview = selection === "preview"
  const full = piece.level >= piece.rarity * 4
  const base = {
    name: `${lookup("artifactSets", piece.setKey).name} +${piece.level}`,
    preview,
    highest: false,
    current: pieceScore(piece, weights).toFixed(1),
    expected: piece.rarity === 5 && !full ? expectedScore(piece, weights).toFixed(1) : "—",
    gain: full && !preview ? "0" : "—",
    chance: "—",
    reference: "",
  }
  if (preview) return { ...base, status: t.overlayPreviewOnly }
  if (!selected) {
    const set = enhancementSet(artifacts, character, settings, borrow)
    if (!set.fits(piece)) return { ...base, gain: "—", status: t.overlayWrongSet }
    if (full) return { ...base, status: t.overlayMax }
    if (!rows) return { ...base, status: t.calculating }
    const estimate = unrankedProjection(piece, artifacts, set)
    return { ...base, ...(estimate && scores(estimate)), status: t.overlayExcluded }
  }
  const result = { ...base, ...scores(selected) }
  if (selected.baseline === "none") return { ...result, status: t.noCurrent }
  if (!best || best.baseline === "none") return { ...result, status: t.overlayZero }
  const gap = best.gain - selected.gain
  if (gap > 1e-8) return { ...result, status: t.overlayLower(amount(gap)) }
  return {
    ...result,
    highest: true,
    status: best.index === selected.index ? t.overlayHighest : t.overlayTied,
  }
}

export function overlayCard(options: Options): OverlayCard {
  const { rows, artifacts, live, focus, pinned, recent, failed, verified, farming } = options
  const character = pinned || focus.character
  const who = character ? lookup("characters", character).name : t.overlayAuto
  const origin = pinned ? t.overlayManual : focus.carried ? t.overlayCarried : t.overlayDetected
  const scope = [who, character && origin].filter(Boolean).join(" · ")
  const {
    best,
    target,
    matched: sameItem,
    selected,
    count,
  } = selectUpgrade(rows ?? [], {
    ...focus,
    character,
  })
  const preview = options.selection === "preview"
  const matched = !!verified && sameItem && !preview
  const pick = focus.index ?? (preview ? focus.possible : undefined)
  const picked = pick !== undefined ? artifacts[pick] : undefined
  const base: OverlayCard = {
    live,
    matched,
    title: focus.slot ? t.farmSlots[focus.slot] : t.overlay,
    scope,
    headline: rows ? t.overlayNone : t.overlayPending,
    main: rows ? t.overlayNoMatch : "",
    current: "",
    expected: "",
    gain: "",
    chance: "",
    stats: [],
    reference: "",
    note: failed ? t.overlayFallback : "",
  }
  if (options.salvage) return salvageCard(base, options.salvage, artifacts)
  if (options.progress) return upgradeCard(base, options.progress, character, options)
  if (!character) {
    return {
      ...base,
      headline: failed ? t.overlayFallback : t.overlayNeedCharacter,
      main: t.overlayReadHint,
      note: picked
        ? [
            t.overlayIdentified,
            lookup("artifactSets", picked.setKey).name,
            `+${picked.level}`,
          ].join(" · ")
        : t.overlayPinHint,
    }
  }
  const { weights } = profileFor(character, options.settings)
  base.equipped = equipment(options, character, weights)
  base.farming = farming
  if (picked && (options.selection || matched) && (!focus.slot || picked.slotKey === focus.slot)) {
    base.selection = selectionDisplay(options, picked, character, weights, selected, best)
  }
  const piece = target && artifacts[target.index]
  if (!piece || !target) return base
  const main = mainStatValue(5, piece.mainStatKey, piece.level)
  const set = lookup("artifactSets", piece.setKey).name
  const slot = t.farmSlots[piece.slotKey]
  const label = !best
    ? t.overlayReserve
    : focus.slot && best.baseline !== "none"
      ? t.overlaySlotTop
      : t.overlayTop
  const next = Math.min(20, (Math.floor(piece.level / 4) + 1) * 4)
  const change =
    recent && live && recent.guid === piece.guid && recent.kind === "enhanced"
      ? rollLabels(piece, recent).join(" · ")
      : ""
  let note = base.note || t.overlayUnverified
  if (!best) note = t.overlayNoGain
  else if (matched) note = [t.overlaySelected, t.overlayNext(next)].join(" · ")
  else if (base.selection && !preview) note = sameItem ? t.overlayNext(next) : t.overlayOther
  return {
    ...base,
    ...scores(target),
    title: [slot, label].join(" · "),
    headline: `${set} +${piece.level}`,
    main: [
      statName(piece.mainStatKey) +
        (main === undefined ? "" : ` ${formatStat(piece.mainStatKey, main)}`),
      target.offSet && t.overlayOffSet,
      target.alternate && t.overlayAlternate,
      companionLabel(target, artifacts) ?? t.overlayCount(count),
    ]
      .filter(Boolean)
      .join(" · "),
    stats: [
      ...piece.substats.map(s => `${statName(s.key)} +${formatStat(s.key, s.value)}`),
      ...piece.unactivatedSubstats
        .slice(0, piece.substats.length === 3 ? 1 : 0)
        .map(s => `${t.overlayPendingStat} ${statName(s.key)} +${formatStat(s.key, s.value)}`),
    ],
    note: change ? `${change} · ${note}` : note,
  }
}
