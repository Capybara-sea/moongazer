// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Drawing on a canvas with the page's own colors and font. */

import "./poolDeck.css"

type Words = {
  size: number
  /** CSS, read in the current theme. */
  color: string
  bold?: boolean
  align?: CanvasTextAlign
  baseline?: CanvasTextBaseline
  /** Squeezed a little to fit, then cut short. */
  max?: number
}
type Radii = number | number[]
/** CSS, or two colors from the top left to the bottom right. */
type Fill = string | readonly [string, string]

/** How far text is squeezed before it is cut short. */
const SQUEEZE = 1.15

export type ShareTheme = "light" | "dark"

/**
 * The canvas knows no CSS variables or classes, so an unseen element of the
 * theme asked for reads them, whatever the page's own; `close` removes it.
 */
export function sharePen(ctx: CanvasRenderingContext2D, theme: ShareTheme) {
  const holder = document.createElement("div")
  // .pool-deck for the pool cards' own colors.
  holder.className = `pool-deck ${theme}`
  holder.style.position = "fixed"
  holder.style.visibility = "hidden"
  const probe = document.createElement("i")
  holder.append(probe)
  document.body.append(holder)
  const family = getComputedStyle(document.body).fontFamily
  const known = new Map<string, string>()
  const read = (key: string, name: string, css: string, property: "color" | "backgroundColor") => {
    let value = known.get(key)
    if (value === undefined) {
      probe.className = name
      probe.style.color = css
      value = getComputedStyle(probe)[property]
      known.set(key, value)
    }
    return value
  }
  const color = (css: string) => read(css, "", css, "color")

  const path = (x: number, y: number, width: number, height: number, radii: Radii) => {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, radii)
  }
  const fade = (
    x: number,
    y: number,
    width: number,
    height: number,
    [from, to]: readonly [string, string],
  ) => {
    const tone = ctx.createLinearGradient(x, y, x + width, y + height)
    tone.addColorStop(0, color(from))
    tone.addColorStop(1, color(to))
    return tone
  }
  const setFont = (size: number, bold = false) => {
    ctx.font = `${bold ? 600 : 400} ${size}px ${family}`
  }
  const measure = (value: string, size: number, bold?: boolean) => {
    setFont(size, bold)
    return ctx.measureText(value).width
  }
  const cut = (value: string, max: number) => {
    if (ctx.measureText(value).width <= max * SQUEEZE) return value
    const chars = Array.from(value)
    while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop()
    return `${chars.join("")}…`
  }

  return {
    ctx,
    color,
    /** The text color of a class. */
    textOf: (name: string) => read(`text ${name}`, name, "", "color"),
    /** The fill of a class. */
    fillOf: (name: string) => read(`fill ${name}`, name, "", "backgroundColor"),
    measure,
    stroke: (path: Path2D, css: string, width: number) => {
      ctx.strokeStyle = color(css)
      ctx.lineWidth = width
      ctx.stroke(path)
    },
    box: (x: number, y: number, width: number, height: number, radii: Radii, fill: Fill) => {
      path(x, y, width, height, radii)
      ctx.fillStyle = typeof fill === "string" ? color(fill) : fade(x, y, width, height, fill)
      ctx.fill()
    },
    /** A border 1 px wide, inside the box as CSS draws it. */
    border: (x: number, y: number, width: number, height: number, radius: number, css: string) => {
      path(x + 0.5, y + 0.5, width - 1, height - 1, radius - 0.5)
      ctx.strokeStyle = color(css)
      ctx.lineWidth = 1
      ctx.stroke()
    },
    /** Draws with everything outside the box left out. */
    clip: (x: number, y: number, width: number, height: number, radii: Radii, draw: () => void) => {
      ctx.save()
      path(x, y, width, height, radii)
      ctx.clip()
      draw()
      ctx.restore()
    },
    words: (value: string, x: number, y: number, style: Words) => {
      setFont(style.size, style.bold)
      ctx.fillStyle = color(style.color)
      ctx.textAlign = style.align ?? "left"
      ctx.textBaseline = style.baseline ?? "middle"
      ctx.fillText(style.max === undefined ? value : cut(value, style.max), x, y, style.max)
    },
    close: () => holder.remove(),
  }
}
export type SharePen = ReturnType<typeof sharePen>
