// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { cn } from "@/lib/cn"
import { useTip } from "./Tip"

type Props = {
  pressed: boolean
  onPress: () => void
  /** Fill and border (before: classes) and text when pressed; the accent unless given. */
  selected?: string
  /** The name read out and shown on hover, for a chip that holds only an icon. */
  label?: string
  className?: string
  children: ReactNode
}

/** A rounded toggle in a row of filters, as in the design; its fill and border press in. */
export function FilterChip({ pressed, onPress, selected, label, className, children }: Props) {
  const tip = useTip<HTMLButtonElement>(label)
  return (
    <button
      {...tip.props}
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onPress}
      className={cn(
        "mg-press flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-3 text-[13px] transition-colors duration-200 ease-[ease] before:-inset-px before:border before:border-border before:bg-surface motion-reduce:transition-none",
        pressed
          ? cn(
              "font-semibold",
              selected ?? "text-accent-foreground before:border-accent before:bg-accent",
            )
          : "hover:before:border-(--field-border)",
        className,
      )}
    >
      {children}
      {tip.bubble}
    </button>
  )
}
