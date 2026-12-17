// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** What a pool's card says beside its pulls, for the card on the page and the share image. */

import { luckOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { formatDate } from "@/lib/format"
import { LUCK_TEXT } from "./items"
import type { PoolCardModel } from "./poolCards"

const t = text.wishes
const c = t.card

export const RANK_FILL: Record<number, string> = {
  5: "var(--gold-fg)",
  4: "var(--purple-fg)",
  3: "color-mix(in srgb, var(--muted) 45%, transparent)",
  2: "color-mix(in srgb, var(--muted) 28%, transparent)",
}

/** The dates of the pool's first and last wish. */
export function cardRange(card: PoolCardModel) {
  return card.first !== undefined && card.last !== undefined
    ? t.row.range(formatDate(card.first), formatDate(card.last))
    : t.row.empty
}

export type PityFact = {
  label: string
  value: number
  /** The wishes it comes within; none draws no fill. */
  of?: number
  fill: string
  /** The text over the fill. */
  on: string
  /** The number's color over the track, as a class. */
  tone: string
}

/** The wishes since the last of the top rank, and since the last of the rank below. */
export function cardPities(card: PoolCardModel): [PityFact, PityFact] {
  const five = card.top === 5
  const four = card.second.rank === 4
  return [
    {
      label: card.novice ? t.row.made : c.since(c.rank(card.top)),
      value: card.pity,
      of: card.of,
      fill: five ? "var(--deck-gold)" : "var(--deck-purple)",
      on: five ? "#4f3422" : "#fff",
      tone: five ? "text-(--gold-fg)" : "text-(--purple-fg)",
    },
    {
      label: c.since(c.rank(card.second.rank)),
      value: card.second.pity,
      of: card.second.of,
      fill: four ? "var(--deck-purple)" : "var(--deck-blue)",
      on: "#fff",
      tone: four ? "text-(--purple-fg)" : "text-(--accent-text)",
    },
  ]
}

const rounded = (value: number | undefined) =>
  value === undefined ? text.number.missing : value.toFixed(2)

/** The averages, and the most and the fewest wishes one of the top rank took; `tone` is a class. */
export function cardStats(card: PoolCardModel): { label: string; value: string; tone?: string }[] {
  const pities = card.tops.map(pull => pull.pity)
  const extreme = (label: string, value: number) =>
    pities.length > 0
      ? { label, value: String(value), tone: LUCK_TEXT[luckOf(value, card.of)] }
      : { label, value: text.number.missing }
  return [
    { label: c.average(c.rank(card.top)), value: rounded(card.average) },
    ...(card.event ? [{ label: c.averageUp, value: rounded(card.averageUp) }] : []),
    extreme(c.worst, Math.max(...pities)),
    extreme(c.best, Math.min(...pities)),
  ]
}

/** A rank's share of the pool's wishes; nothing for a pool without any. */
export function cardRate(card: PoolCardModel, count: number) {
  return card.total > 0 ? t.row.rate(count / card.total) : ""
}
