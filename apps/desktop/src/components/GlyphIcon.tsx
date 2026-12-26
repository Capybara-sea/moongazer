// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { cn } from "@/lib/cn"
import { iconUrl } from "@/lib/iconUrl"

type Props = {
  /** The game's icon name of a white glyph, e.g. UI_BtnIcon_RelicType1. */
  icon: string
  /** Size of the glyph. */
  className?: string
}

/**
 * One of the game's white glyphs, drawn in the text color through a mask, so
 * it follows the theme and a pressed chip's color. It shows nothing until the
 * icon loads, or when no host has it: the text beside it still names it.
 */
export function GlyphIcon({ icon, className }: Props) {
  const url = `url("${iconUrl(icon)}")`
  return (
    <span
      aria-hidden
      className={cn("inline-block flex-none bg-current", className)}
      style={{
        maskImage: url,
        maskSize: "contain",
        maskRepeat: "no-repeat",
        maskPosition: "center",
      }}
    />
  )
}
