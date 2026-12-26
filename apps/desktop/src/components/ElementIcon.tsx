// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { CSSProperties } from "react"
import { ELEMENT_ICONS, type Element } from "@/domain/elements"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { iconUrl } from "@/lib/iconUrl"
import { GameIcon } from "./GameIcon"

/** Each glyph's size and offset, as shares of the box, that match the game's colored icons. */
const FIT: Record<Element, { scale: number; x: number; y: number }> = {
  pyro: { scale: 1.125, x: -0.008, y: 0 },
  hydro: { scale: 1.172, x: 0, y: 0 },
  anemo: { scale: 1.164, x: 0, y: -0.02 },
  electro: { scale: 1.172, x: 0, y: 0 },
  dendro: { scale: 1.102, x: 0, y: 0.016 },
  cryo: { scale: 1.094, x: -0.008, y: 0 },
  geo: { scale: 1.18, x: 0, y: 0 },
}

type Props = {
  element: Element
  /** Size of the box, and of the character it shows until the glyph loads. */
  className?: string
}

/**
 * An element's icon: the game's white glyph in the element's color, on a soft
 * glow and with a thin dark edge (.element-icon in index.css). Its tip names it.
 */
export function ElementIcon({ element, className }: Props) {
  const icon = ELEMENT_ICONS[element]
  const { scale, x, y } = FIT[element]
  const style = {
    "--icon": `url("${iconUrl(icon)}")`,
    "--color": `var(--el-${element}-glyph)`,
    "--glow": `var(--el-${element}-glow)`,
    "--edge": `var(--el-${element}-edge)`,
    "--size": `${scale * 100}%`,
    "--x": `${(x / scale - 0.5) * 100}%`,
    "--y": `${(y / scale - 0.5) * 100}%`,
  } as CSSProperties
  return (
    <GameIcon
      icon={icon}
      label={text.game.elementLong(text.game.elements[element])}
      // The glyph and its edge reach a little past the box.
      className={cn("overflow-visible", className)}
    >
      <span aria-hidden className="element-icon" style={style}>
        <span />
      </span>
    </GameIcon>
  )
}
