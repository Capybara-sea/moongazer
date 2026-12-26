// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { cn } from "@/lib/cn"

/** How a score compares with the one it would replace: the difference, signed, green when higher. */
export function ScoreChange({ by, className }: { by: number; className?: string }) {
  const up = by >= 0.05
  // A difference that rounds to nothing shows no sign.
  const shown = Math.abs(by) < 0.05 ? "0.0" : by.toFixed(1)
  return (
    <span className={cn("tabular", up ? "text-(--ok)" : "text-muted", className)}>
      {up ? `+${shown}` : shown.replace("-", "\u2212")}
    </span>
  )
}
