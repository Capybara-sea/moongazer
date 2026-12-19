// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { LucideIcon } from "lucide-react"
import { arrowPick } from "@/lib/arrowPick"
import { cn } from "@/lib/cn"
import { useSelectionBox } from "@/lib/useSelectionBox"
import { Tip } from "./Tip"

type Props<T extends string> = {
  /** The group's name read out, such as "display mode". */
  label: string
  value: T
  /** Each option's label is read out and shown on hover. */
  options: readonly { value: T; label: string; icon: LucideIcon }[]
  onChange: (value: T) => void
}

/**
 * Icon buttons in one field, as tall as the toolbar's selects, that pick how a
 * list shows; a tinted block slides to the picked one.
 */
export function ViewToggle<T extends string>({ label, value, options, onChange }: Props<T>) {
  const picked = options.findIndex(option => option.value === value)
  const { group, box } = useSelectionBox<HTMLDivElement>(
    picked,
    options.map(option => option.value).join("\n"),
  )
  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      className="mg-segments relative flex h-9 flex-none gap-0.5 rounded-[8px] border border-(--field-border) bg-(--field-background) p-0.5"
    >
      {options.map((option, index) => {
        const Icon = option.icon
        const on = option.value === value
        return (
          <Tip
            key={option.value}
            data-picked={on || undefined}
            content={option.label}
            className="contents"
          >
            {/* biome-ignore lint/a11y/useSemanticElements: a button that reads as a radio, picked with the arrows (arrowPick) */}
            <button
              data-item
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={option.label}
              tabIndex={on || (picked < 0 && index === 0) ? 0 : -1}
              onKeyDown={arrowPick}
              onClick={() => onChange(option.value)}
              className={cn(
                "relative flex w-[34px] cursor-pointer items-center justify-center rounded-[6px] transition-colors duration-200 ease-[ease] focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:-outline-offset-2 motion-reduce:transition-none",
                on ? "text-foreground" : "text-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden size={15} />
            </button>
          </Tip>
        )
      })}
      {box && (
        <span
          aria-hidden
          className="mg-selection absolute inset-y-0.5 left-0 rounded-[6px] bg-(--accent-soft)"
          style={{ width: box.width, translate: `${box.x}px 0` }}
        />
      )}
    </div>
  )
}
