// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { diff, percent } from "@/components/loadouts/labels"
import { formatStat, mainStatValue } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import { enhancementSet, type Projection, unrankedProjection } from "@/domain/loadouts/enhancement"
import type { Settings } from "@/domain/loadouts/profiles"
import { expectedScore, type NextRolls, pieceScore } from "@/domain/loadouts/score"
import type { EnhancementProgress } from "@/domain/loadouts/upgradeTracker"
import { lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import type { OverlayCard } from "@/lib/backend/enhancement"

const t = text.loadouts

export function referenceLabel(row: Projection, original = false) {
  const score = row.base.toFixed(1)
  if (row.companion) return t.swapTarget(t.farmSlots[row.companion.slot], score)
  if (row.pairedReference) return t.swapReference(score)
  const label = original
    ? t.trackingInitial
    : row.baseline === "worn"
      ? t.overlayWorn
      : t.overlayAvailable
  return `${label} ${score}`
}

export function companionLabel(row: Projection, artifacts: Artifact[]) {
  const piece = row.companion && artifacts[row.companion.index]
  if (!piece) return
  return t.swapWith(
    t.farmSlots[piece.slotKey],
    lookup("artifactSets", piece.setKey).name,
    statName(piece.mainStatKey),
  )
}

type Options = {
  artifacts: Artifact[]
  settings: Settings
  borrow: boolean
  comparison?: ReturnType<typeof upgradeComparison>
}

export function upgradeComparison(
  piece: Artifact,
  character: string,
  options: Options,
  initial?: Artifact,
  prepared?: NextRolls,
) {
  const set = enhancementSet(options.artifacts, character, options.settings, options.borrow)
  const fits = set.fits(piece)
  const projection = fits
    ? unrankedProjection(piece, options.artifacts, set, initial, prepared)
    : undefined
  return { fits, projection, weights: set.profile.weights }
}

export function upgradeCard(
  base: OverlayCard,
  progress: EnhancementProgress,
  character: string | undefined,
  options: Options,
): OverlayCard {
  const tracking: string[] = []
  const card = {
    ...base,
    tracking,
    synced: !!progress.synced && base.live,
    matched: false,
    main: "",
    title: t.tracking,
    headline: t.trackingReading,
    scope: character ? base.scope : t.trackingUnbound,
    note: "",
  }
  const { piece, previous, initial, checking } = progress
  if (!piece) {
    if (progress.titleSet) {
      card.headline = lookup("artifactSets", progress.titleSet).name
      card.note = t.trackingReading
    }
    return card
  }
  const { mainStatKey, rarity, level, slotKey, setKey } = piece
  const main = mainStatValue(rarity, mainStatKey, level)
  const slot = t.farmSlots[slotKey]
  const name = setKey ? lookup("artifactSets", setKey).name : slot
  card.title = setKey ? [t.tracking, slot].join(" · ") : t.tracking
  card.headline = `${name} +${level}`
  card.main = [statName(mainStatKey), main === undefined ? "" : formatStat(mainStatKey, main)].join(
    " ",
  )
  const labels = piece.substats.map(({ key, value }) => {
    const current = formatStat(key, value)
    const old = previous?.substats.find(stat => stat.key === key)
    const prior = old && formatStat(key, old.value)
    card.tracking.push(!previous || prior === current ? "" : prior ? `+${prior}` : t.trackingNew)
    return `${statName(key)} +${current}`
  })
  card.stats = labels
  const full = level >= rarity * 4
  const next = full ? t.overlayMax : t.trackingNext((Math.floor(level / 4) + 1) * 4)
  const change = previous && `${t.trackingUpdated} +${previous.level} → +${level}`
  const notes = character ? [change, next] : [change || t.trackingHint]
  if (character) {
    const comparison = options.comparison ?? upgradeComparison(piece, character, options, initial)
    const { weights, projection } = comparison
    const score = projection?.current ?? pieceScore(piece, weights)
    card.current = score.toFixed(1)
    card.expected =
      rarity === 5 ? (projection?.expected ?? expectedScore(piece, weights)).toFixed(1) : "—"
    card.gain = previous ? diff(score - pieceScore(previous, weights)) : "—"
    card.chance = "—"
    if (rarity !== 5) card.reference = t.trackingFiveStar
    else if (setKey) {
      if (!comparison.fits) card.reference = t.overlayWrongSet
      else {
        if (projection && projection.baseline !== "none") {
          card.chance = percent(projection.chance)
          card.reference = [
            companionLabel(projection, options.artifacts),
            referenceLabel(projection, projection.original),
          ]
            .filter(Boolean)
            .join(" · ")
        } else card.reference = t.noCurrent
      }
    } else card.reference = t.trackingUnknownSet
  } else {
    card.reference = next
  }
  card.note = checking ? t.trackingReading : notes.filter(Boolean).join(" · ")
  return card
}
