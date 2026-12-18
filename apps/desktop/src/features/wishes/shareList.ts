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
  /** Some of the top rank are left out. */
  more: boolean
  /** The lines a grid's names have room for. */
  nameLines: number
}

export const ROW = { icon: 26, list: 8 + 26 + 6 + LANE + 9, bar: 37, current: 44, version: 23 }
/** The grid's line for a name, and for the wishes under it. */
export const NAME_LINE = 15
export const PITY = 20
/** The most a list takes, so the picture stays at twice the size with its notes, owner and logo. */
export const LIST_MOST = 7600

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
  const listed = view === "grid" ? kept : [...runs.filter(run => !run.pull), ...kept]
  const versioned = view === "bar" && card.group === "genshin" ? withVersions(listed) : listed
  const items = view === "grid" ? versioned : fitting(versioned, view)
  const shown = items.filter(item => item.pull).length
  const notes: string[] = []
  if (ended.length === 0) notes.push(t.card.none(t.card.rank(card.top)))
  if (shown < kept.length) notes.push(t.share.tooLong(shown, ended.length))
  else if (shown < ended.length) notes.push(t.share.recentOf(shown, ended.length))
  if (view === "bar" && items.some(item => item.edge)) notes.push(t.archive.intervalEdge)
  return {
    view,
    items,
    notes,
    more: shown < ended.length,
    // Miliastra Wonderland's names carry their kind in front.
    nameLines: longNames || card.group === "ugc" ? 2 : 1,
  }
}

/** A list or bar row's height. */
function rowOf(view: CardView, item: ShareItem) {
  if (view === "list") return ROW.list
  return item.pull ? ROW.bar + (item.version ? ROW.version : 0) : ROW.current
}

/** The rows from the top that fit in `LIST_MOST`; the older ones are left out. */
function fitting(items: readonly ShareItem[], view: CardView): ShareItem[] {
  let used = 0
  const over = items.findIndex(item => {
    used += rowOf(view, item)
    return used > LIST_MOST
  })
  return over < 0 ? [...items] : items.slice(0, over)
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
      grid ? CELL + 2 + nameLines * NAME_LINE + 2 + PITY + 10 : rowOf(view, item),
    ),
    head: grid ? 0 : 22,
    foot: notes.length,
  }
}
