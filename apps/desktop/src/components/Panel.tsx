// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ComponentProps } from "react"
import { cn } from "@/lib/cn"

/**
 * A card that is a button as a whole: it lightens under the pointer, shows a focus ring and,
 * unlike buttons, does not shrink when pressed.
 */
export const CARD_CLICK =
  "cursor-pointer text-left transition-colors duration-200 ease-[ease] hover:border-(--field-hover) hover:bg-[color-mix(in_oklab,var(--surface),var(--foreground)_5%)] focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"

/** A card whose list changes with useListGlide: nothing of it shows past its edge as it grows. */
export const GLIDES = "relative data-gliding:[overflow-clip-margin:0px]"

/** A card as in the design: a glass surface with a thin border and 16 px corners. */
export function Panel({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "glass flex flex-col gap-3 rounded-[16px] border border-border bg-surface px-5 py-4.5",
        className,
      )}
      {...props}
    />
  )
}
