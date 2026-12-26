// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { statLabel } from "@/components/loadouts/labels"
import { formatStat } from "@/domain/builds"
import type { Artifact } from "@/domain/good"
import type { DiscardReport, DiscardSummary, Rating, Verdict } from "@/domain/loadouts/discard"
import type { SalvageFocus } from "@/domain/loadouts/salvage"
import { lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import type { OverlayCard } from "@/lib/backend/enhancement"
import { formatNumber } from "@/lib/format"

const t = text.loadouts

export type Salvage = SalvageFocus & {
  report?: DiscardReport
  summary?: DiscardSummary
  failed?: boolean
  incomplete?: boolean
}

export function ratingLabel(rating: Rating) {
  return [
    lookup("characters", rating.character).name,
    t.scrapExpected(rating.score.toFixed(1)),
    rating.off && t.scrapLoose(rating.adjusted.toFixed(1)),
    t.scrapRating(formatNumber(Math.round(rating.draws))),
  ]
    .filter(Boolean)
    .join(" · ")
}

function decision(row: Verdict, live: boolean, piece: Artifact) {
  switch (row.state) {
    case "protected": {
      const a = text.artifacts
      const reasons = [
        piece.lock && a.locked,
        piece.location && t.worn,
        piece.astralMark && a.astralMark,
        piece.elixirCrafted && a.elixir,
        piece.level > 0 && t.scrapEnhanced,
      ]
      return [t.scrapProtected, reasons.filter(Boolean).join(" · ") || t.scrapLimit] as const
    }
    case "keep":
      return [t.scrapKeep, t.scrapRare] as const
    case "review":
      return [t.scrapReview, row.users ? t.scrapNoData : t.scrapNoOwner] as const
    case "discard":
      return [live ? t.scrapDiscard : t.scrapStale, t.scrapReason] as const
  }
}

export function salvageCard(
  base: OverlayCard,
  { index, setKey, slot, report, summary, failed, incomplete }: Salvage,
  inventory: Artifact[],
): OverlayCard {
  const piece = index === undefined ? undefined : inventory[index]
  const currentSet = setKey ?? piece?.setKey
  const currentSlot = slot ?? piece?.slotKey
  const ready = failed || incomplete ? undefined : (report ?? summary)
  const row = index === undefined || !ready ? undefined : report?.rows[index]
  const empty = { total: 0, discard: 0, onSet: 0, loose: 0 }
  const card: OverlayCard = {
    ...base,
    salvage: {
      set:
        ready && currentSet
          ? {
              ...empty,
              ...ready.bySet.get(currentSet),
              name: lookup("artifactSets", currentSet).name,
            }
          : undefined,
      slot:
        ready && currentSlot
          ? { ...empty, ...ready.bySlot.get(currentSlot), name: t.farmSlots[currentSlot] }
          : undefined,
    },
    matched: false,
    scope: t.scrap,
    title: ready ? t.scrapCount(ready.count, ready.roster) : "",
    headline: incomplete
      ? t.scrapUnknown
      : failed
        ? t.calcFailed
        : report
          ? t.scrapWait
          : ready
            ? t.scrapUpdating
            : t.calculating,
    main: "",
    reference: "",
    note: ready ? t.scrapMatch : "",
  }
  if (!piece || !row || currentSet !== piece.setKey || currentSlot !== piece.slotKey) return card
  const [verdict, reason] = decision(row, base.live, piece)
  card.headline = verdict
  card.main = [
    lookup("artifactSets", piece.setKey).name,
    text.game.slots[piece.slotKey],
    statLabel(piece.mainStatKey),
    `+${piece.level}`,
  ].join(" · ")
  card.stats = piece.substats.map(s => `${statName(s.key)} +${formatStat(s.key, s.value)}`)
  card.reference = row.rating && (row.use || row.state === "discard") ? ratingLabel(row.rating) : ""
  if (row.use) {
    const usage = row.use === "onSet" ? t.scrapOnSet : t.scrapOffSet
    card.reference = [usage, card.reference].filter(Boolean).join(" · ")
  }
  card.note = reason
  return card
}
