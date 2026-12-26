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
/** The inner width of a card's list, about the page's. */
export const COLUMN = 6 * (CELL + CELL_GAP) - CELL_GAP
const LIST_PADDING = 14
/** Between the list and the notes, and under the notes. */
export const FOOT_GAP = 8
const FOOT_PADDING = 24
export const FOOT_LINE = 18
/** The line of the nickname and the UID, and the logo's. */
export const OWNER = 28
export const LOGO = 28

/** A grid this tall gets more than six in a row; taller only when the picture gets too wide. */
const GRID_HEIGHT = 2400
/** Twice the size on the page, unless a side would pass what the WebView can draw. */
const SCALE = 2
const MAX_SIDE = 16384

/** A card's pulls as the layout sees them: rows down one column, or a grid's cells. */
export type ListSize = {
  /** Each item's height; in a grid all have the same. */
  heights: readonly number[]
  grid: boolean
  /** The axis or heading over the list. */
  head: number
  /** The lines of notes under them. */
  foot: number
}

export type Spot = { x: number; y: number }
export type CardPlace = Spot & {
  width: number
  height: number
  /** The top left of the list, of each item, and of the notes. */
  list: Spot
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

function placeCard(list: ListSize, x: number, y: number, most: number): CardPlace {
  const left = x + CARD_PADDING
  const top = y + HEAD + TOTALS + FACTS + LIST_PADDING
  const { heights, grid, head } = list
  const tall = heights[0] ?? 0
  const perRow = grid
    ? Math.max(6, Math.ceil(heights.length / Math.max(1, Math.floor(most / tall))))
    : 1
  let below = 0
  const spots = heights.map((height, i) => {
    if (grid) return { x: (i % perRow) * (CELL + CELL_GAP), y: Math.floor(i / perRow) * tall }
    const spot = { x: 0, y: below }
    below += height
    return spot
  })
  const inner = grid ? perRow * (CELL + CELL_GAP) - CELL_GAP : COLUMN
  const deep = spots.reduce((max, spot, i) => Math.max(max, spot.y + (heights[i] ?? 0)), 0)
  const footY = top + head + deep + FOOT_GAP
  return {
    x,
    y,
    width: inner + 2 * CARD_PADDING,
    height: footY + list.foot * FOOT_LINE + FOOT_PADDING - y,
    list: { x: left, y: top },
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
  let most = GRID_HEIGHT
  let cards = place(most)
  while (widthOf(cards) > MAX_SIDE / SCALE && most < 3 * GRID_HEIGHT) {
    most += GRID_HEIGHT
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
