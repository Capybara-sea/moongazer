// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The share image: the picked pools' cards as the page shows them, in its language and either theme. */

import logoUrl from "@logo/icon.svg?url"
import { lang, text } from "@/i18n"
import { iconUrl } from "@/lib/iconUrl"
import type { CardView } from "@/stores/poolCardStore"
import type { PoolCardModel } from "./poolCards"
import { drawCard } from "./shareCard"
import {
  type CardPlace,
  FOOT_GAP,
  LOGO,
  layoutShare,
  OWNER,
  PADDING,
  type ShareLayout,
} from "./shareLayout"
import { listSize, shareList } from "./shareList"
import { type SharePen, type ShareTheme, sharePen } from "./sharePen"
import { drawNotes, drawPulls } from "./shareRows"

/** What loads before drawing. An icon no host has is not in `icons`. */
export type ShareImages = { logo?: HTMLImageElement; icons: Map<string, HTMLImageElement> }

/** With CORS, so the canvas can still be saved with the image on it. */
function loadImage(url: string) {
  return new Promise<HTMLImageElement | undefined>(resolve => {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => resolve(image)
    image.onerror = () => resolve(undefined)
    image.src = url
  })
}

/** Loads the logo, the cards' icons and the UI font; failures only leave their part out. */
export async function loadShareImages(cards: readonly PoolCardModel[]): Promise<ShareImages> {
  const { fontFamily } = getComputedStyle(document.body)
  const fonts = [400, 600].map(weight =>
    document.fonts.load(`${weight} 16px ${fontFamily}`, "\u671b0").catch(() => []),
  )
  const icons = new Map<string, HTMLImageElement>()
  const names = new Set(cards.flatMap(card => card.tops.flatMap(pull => pull.icon ?? [])))
  const loading = [...names].map(async name => {
    const image = await loadImage(iconUrl(name))
    if (image) icons.set(name, image)
  })
  const [logo] = await Promise.all([loadImage(logoUrl), ...fonts, ...loading])
  return { logo, icons }
}

export type ShareOptions = {
  theme: ShareTheme
  /** Shown above the cards when given. */
  nickname?: string
  uid?: number
  logo: boolean
  /** Only the newest few of each pool's top rank. */
  recent: boolean
}

/** Draws the cards into `canvas`, sized to fit them. */
export function drawShare(
  canvas: HTMLCanvasElement,
  cards: readonly { card: PoolCardModel; view: CardView }[],
  { theme, nickname, uid, logo, recent }: ShareOptions,
  images: ShareImages,
): ShareLayout {
  const lists = cards.map(({ card, view }) => shareList(card, view, recent, lang === "en"))
  const owner = nickname !== undefined || uid !== undefined
  const layout = layoutShare(lists.map(listSize), { owner, logo })
  canvas.width = Math.round(layout.width * layout.scale)
  canvas.height = Math.round(layout.height * layout.scale)
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("no canvas to draw on")
  ctx.scale(layout.scale, layout.scale)
  ctx.imageSmoothingQuality = "high"
  const pen = sharePen(ctx, theme)
  try {
    drawBackground(pen, layout)
    for (const [index, { card }] of cards.entries()) {
      const at = layout.cards[index]
      const list = lists[index]
      if (!at || !list) continue
      drawCard(pen, card, at)
      const pulls = (on: SharePen) => drawPulls(on, card, list, at, images.icons)
      if (list.more) drawFading(pen, theme, layout.scale, at, pulls)
      else pulls(pen)
      drawNotes(pen, list.notes, at)
    }
    if (layout.ownerY !== undefined) drawOwner(pen, layout, layout.ownerY, nickname, uid)
    if (layout.logoY !== undefined) drawLogo(pen, layout.width / 2, layout.logoY, images.logo)
  } finally {
    pen.close()
  }
  return layout
}

/** How far up from the list's end its pulls fade out, when there are more than it shows. */
const FADE = 48

/**
 * The pulls with their end fading out. The card is see-through, so the end is
 * drawn apart, erased by degrees and laid over the rest.
 */
function drawFading(
  pen: SharePen,
  theme: ShareTheme,
  scale: number,
  at: CardPlace,
  draw: (on: SharePen) => void,
) {
  const top = at.foot.y - FOOT_GAP - FADE
  const layer = document.createElement("canvas")
  layer.width = Math.ceil(at.width * scale)
  layer.height = Math.ceil(FADE * scale)
  const ctx = layer.getContext("2d")
  if (!ctx) {
    draw(pen)
    return
  }
  pen.clip(at.x, at.y, at.width, top - at.y, 0, () => draw(pen))
  ctx.imageSmoothingQuality = "high"
  ctx.scale(scale, scale)
  ctx.translate(-at.x, -top)
  const end = sharePen(ctx, theme)
  try {
    draw(end)
  } finally {
    end.close()
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalCompositeOperation = "destination-out"
  const fade = ctx.createLinearGradient(0, 0, 0, layer.height)
  fade.addColorStop(0, "rgb(0 0 0 / 0)")
  fade.addColorStop(1, "rgb(0 0 0)")
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, layer.width, layer.height)
  pen.ctx.drawImage(layer, at.x, top, layer.width / scale, layer.height / scale)
}

/** The page's background: the base color and its two glows, spread over the image. */
function drawBackground({ ctx, color, box }: SharePen, { width, height }: ShareLayout) {
  box(0, 0, width, height, 0, "var(--background)")
  const glow = (x: number, y: number, css: string) => {
    const radius = Math.max(width, height) * 0.6
    const from = color(css)
    const fill = ctx.createRadialGradient(x, y, 0, x, y, radius)
    fill.addColorStop(0, from)
    // The same color seen through: plain `transparent` would turn the fade gray.
    fill.addColorStop(1, from.replace(/[\d.]+\)$/, "0)"))
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, width, height)
  }
  glow(width * 0.78, height * 0.04, "var(--glow-a)")
  glow(width * 0.1, height * 0.96, "var(--glow-b)")
}

function drawOwner(
  pen: SharePen,
  { width }: ShareLayout,
  y: number,
  nickname: string | undefined,
  uid: number | undefined,
) {
  const line = y + OWNER / 2
  const label = uid === undefined ? "" : `UID ${uid}`
  const room = width - 2 * PADDING - pen.measure(label, 13) - 12
  let x = PADDING
  if (nickname !== undefined) {
    pen.words(nickname, x, line, { size: 20, color: "var(--foreground)", bold: true, max: room })
    x += Math.min(room, pen.measure(nickname, 20, true)) + 12
  }
  pen.words(label, x, line + 2, { size: 13, color: "var(--muted)" })
}

function drawLogo(pen: SharePen, middle: number, y: number, image: HTMLImageElement | undefined) {
  const name = pen.measure(text.appName, 15, true)
  const latin = pen.measure(text.appNameLatin, 12)
  let x = middle - (LOGO + 8 + name + 8 + latin) / 2
  if (image) pen.ctx.drawImage(image, x, y, LOGO, LOGO)
  x += LOGO + 8
  const line = y + LOGO / 2
  pen.words(text.appName, x, line, { size: 15, color: "var(--foreground)", bold: true })
  pen.words(text.appNameLatin, x + name + 8, line, { size: 12, color: "var(--muted)" })
}
