// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useState } from "react"
import { cn } from "@/lib/cn"

type Props = {
  shown: string
  revealed?: string | false
  className?: string
}

/**
 * A name as the game shows it before a story reveals more; on hover, the name after. Both share
 * one cell, so the line keeps the wider one's width and does not shift. Grid items do not inherit
 * truncation, so each name truncates itself in a column allowed to shrink.
 */
export function RevealOnHover({ shown, revealed, className }: Props) {
  const [hovered, setHovered] = useState(false)
  if (!revealed) return <span className={className}>{shown}</span>
  return (
    <span
      className={cn("mg-swap min-w-0 grid-cols-[minmax(0,1fr)] justify-items-start", className)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <span className={cn("max-w-full truncate", !hovered && "is-shown")}>{shown}</span>
      <span aria-hidden className={cn("max-w-full truncate", hovered && "is-shown")}>
        {revealed}
      </span>
    </span>
  )
}
