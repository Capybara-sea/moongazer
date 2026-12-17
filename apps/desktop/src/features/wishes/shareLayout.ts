// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Where everything goes in the share image, in CSS pixels; shareImage.ts draws it. */

export const PADDING = 24
const GAP = 16
export const CARD_PADDING = 17
export const HEAD = 48
export const TOTALS = 114
export const FACTS = 148
/** A pull's icon in the grid, and the gap beside it. */
export const CELL = 63
export const CELL_GAP = 6
/** The inner width of a card of one column, about the page's. */
export const COLUMN = 6 * (CELL + CELL_GAP) - CELL_GAP
const COLUMN_GAP = 28
const LIST_PADDING = 14
export const FOOT_LINE = 18
/** The line of the nickname and the UID, and the logo's. */
export const OWNER = 28
export const LOGO = 28

/** A list this tall goes on in another column of its card; taller only when the picture gets too wide. */
const LIST_HEIGHT = 2400
/** Twice the size on the page, unless a side would pass what the WebView can draw. */
const SCALE = 2
const MAX_SIDE = 16384

/** A card's pulls as the layout sees them: rows down its columns, or a grid's cells. */
export type ListSize = {
  /** Each item's height; in a grid all have the same. */
  heights: readonly number[]
  grid: boolean
  /** The axis or heading over every column. */
  head: number
  /** The lines of notes under them. */
  foot: number
}

export type Spot = { x: number; y: number }
export type CardPlace = Spot & {
  width: number
  height: number
  /** The top left of each column, of each item, and of the notes. */
  columns: Spot[]
  items: Spot[]
  foot: Spot
}
export type ShareLayout = {
  width: number
  height: number
  scale: number
  /** One for each card, in their order. */
  cards: CardPlace[]
  /** The top of the nickname and UID's line, and of the logo's; none without them. */
  ownerY?: number
  logoY?: number
}

/** Items down as few columns as keep to about `most`, evenly filled: each one's column and its y there. */
function flow(heights: readonly number[], most: number) {
  const total = heights.reduce((sum, height) => sum + height, 0)
  const even = total / Math.max(1, Math.ceil(total / most))
  let column = 0
  let y = 0
  return heights.map(height => {
    // Past the even share rather than short of it, or the last items would need one more.
    if (y >= even) {
      column++
      y = 0
    }
    const spot = { column, y }
    y += height
    return spot
  })
}

function placeCard(list: ListSize, x: number, y: number, most: number): CardPlace {
  const left = x + CARD_PADDING
  const top = y + HEAD + TOTALS + FACTS + LIST_PADDING
  const { heights, grid, head } = list
  const tall = heights[0] ?? 0
  const perRow = grid
    ? Math.max(6, Math.ceil(heights.length / Math.max(1, Math.floor(most / tall))))
    : 1
  const spots = grid
    ? heights.map((_, i) => ({
        x: (i % perRow) * (CELL + CELL_GAP),
        y: Math.floor(i / perRow) * tall,
      }))
    : flow(heights, most).map(spot => ({ x: spot.column * (COLUMN + COLUMN_GAP), y: spot.y }))
  const starts = grid ? [0] : [...new Set([0, ...spots.map(spot => spot.x)])]
  const inner = grid
    ? perRow * (CELL + CELL_GAP) - CELL_GAP
    : starts.length * (COLUMN + COLUMN_GAP) - COLUMN_GAP
  const deep = spots.reduce((max, spot, i) => Math.max(max, spot.y + (heights[i] ?? 0)), 0)
  const footY = top + head + deep
  return {
    x,
    y,
    width: inner + 2 * CARD_PADDING,
    height: footY + list.foot * FOOT_LINE + LIST_PADDING - y,
    columns: starts.map(start => ({ x: left + start, y: top })),
    items: spots.map(spot => ({ x: left + spot.x, y: top + head + spot.y })),
    foot: { x: left, y: footY },
  }
}

/**
 * The pools' cards side by side in one row, all as tall as the one with the longest list.
 * `owner`: the nickname, the UID or both are shown above them.
 */
export function layoutShare(
  lists: readonly ListSize[],
  { owner, logo }: { owner: boolean; logo: boolean },
): ShareLayout {
  const top = PADDING + (owner ? OWNER + GAP : 0)
  const place = (most: number) => {
    let x = PADDING
    return lists.map(list => {
      const card = placeCard(list, x, top, most)
      x += card.width + GAP
      return card
    })
  }
  const widthOf = (cards: readonly CardPlace[]) =>
    cards.reduce((sum, card) => sum + card.width + GAP, 2 * PADDING - GAP)
  let most = LIST_HEIGHT
  let cards = place(most)
  while (widthOf(cards) > MAX_SIDE / SCALE && most < 3 * LIST_HEIGHT) {
    most += LIST_HEIGHT
    cards = place(most)
  }
  const width = widthOf(cards)
  const bottom = cards.reduce((max, card) => Math.max(max, card.y + card.height), top)
  const height = bottom + (logo ? GAP + LOGO + GAP : PADDING)
  return {
    width,
    height,
    scale: Math.min(SCALE, MAX_SIDE / Math.max(width, height)),
    cards: cards.map(card => ({ ...card, height: bottom - top })),
    ownerY: owner ? PADDING : undefined,
    logoY: logo ? bottom + GAP : undefined,
  }
}
