// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** What a card lists in the share image, in the view picked for it, and how much room that takes. */

import { text } from "@/i18n"
import type { CardView } from "@/stores/poolCardStore"
import { PAGE_SIZE, presentPool } from "./archivePresentation"
import { LANE } from "./laneMarks"
import type { CardPull, PoolCardModel } from "./poolCards"
import { CELL, type ListSize } from "./shareLayout"

const t = text.wishes

/** How many of the top rank the newest only are. */
export const RECENT = PAGE_SIZE

/** A pull of the top rank, or without one the run still going. */
export type ShareItem = {
  pull?: CardPull
  /** The wishes it took, or those made since the last. */
  count: number
  /** Counted from the records' start: it may have taken more. */
  edge: boolean
  /** The run's first wish in the card's pulls. */
  start: number
  /** The version that starts with it, over a bar. */
  version?: string
}
export type ShareList = {
  view: CardView
  items: ShareItem[]
  notes: string[]
  /** The lines a grid's names have room for. */
  nameLines: number
}

export const ROW = { icon: 26, list: 8 + 26 + 6 + LANE + 9, bar: 37, current: 44, version: 23 }
/** The grid's line for a name, and for the wishes under it. */
export const NAME_LINE = 15
export const PITY = 20

/** `longNames`: names take two lines, as English ones do. */
export function shareList(
  card: PoolCardModel,
  view: CardView,
  recent: boolean,
  longNames: boolean,
): ShareList {
  const runs = presentPool(card.pulls, card.top).fragments.map(({ start, end, terminal }) => ({
    pull: terminal,
    start,
    count: end - start,
    edge: start === 0,
  }))
  const ended = runs.filter(run => run.pull)
  const kept = recent ? ended.slice(0, RECENT) : ended
  const items = view === "grid" ? kept : [...runs.filter(run => !run.pull), ...kept]
  const notes: string[] = []
  if (ended.length === 0) notes.push(t.card.none(t.card.rank(card.top)))
  if (ended.length > kept.length) notes.push(t.share.recentOf(kept.length, ended.length))
  if (view === "bar" && items.some(item => item.edge)) notes.push(t.archive.intervalEdge)
  return {
    view,
    items: view === "bar" && card.group === "genshin" ? withVersions(items) : items,
    notes,
    // Miliastra Wonderland's names carry their kind in front.
    nameLines: longNames || card.group === "ugc" ? 2 : 1,
  }
}

function withVersions(items: readonly ShareItem[]): ShareItem[] {
  const { barVersion, unknownVersion } = t.archive
  return items.map((item, i) => {
    const before = items[i - 1]?.pull
    if (!item.pull || (before && before.version === item.pull.version)) return item
    const { version } = item.pull
    return { ...item, version: version ? barVersion(version) : unknownVersion }
  })
}

export function listSize({ view, items, notes, nameLines }: ShareList): ListSize {
  const grid = view === "grid"
  return {
    grid,
    heights: items.map(item =>
      grid
        ? CELL + 2 + nameLines * NAME_LINE + 2 + PITY + 10
        : view === "list"
          ? ROW.list
          : !item.pull
            ? ROW.current
            : ROW.bar + (item.version ? ROW.version : 0),
    ),
    head: grid ? 0 : 22,
    foot: notes.length,
  }
}
