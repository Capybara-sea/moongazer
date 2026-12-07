// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import type { ReactNode } from "react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"

type Props = {
  children: ReactNode
  /** What goes under the line, such as ClearFilters. */
  action?: ReactNode
}

/** A dashed box saying a list has nothing to show. */
export function EmptyState({ children, action }: Props) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[14px] border border-border border-dashed px-4 py-10 text-center text-[13px] text-muted">
      <p>{children}</p>
      {action}
    </div>
  )
}

/** The same inside a card: a gray line, with the action beside it. */
export function EmptyLine({ children, action, className }: Props & { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 p-3 text-[13px] text-muted", className)}>
      <p>{children}</p>
      {action}
    </div>
  )
}

/**
 * The button that puts a list's filters and search back, under an empty list. It goes away
 * with the empty list, so focus moves to the search box of its page or dialog, or to the dialog.
 */
export function ClearFilters({ onPress }: { onPress: () => void }) {
  return (
    <Button
      variant="tertiary"
      size="sm"
      onPress={e => {
        const scope = e.target.closest<HTMLElement>('[role="dialog"], [data-page]')
        onPress()
        requestAnimationFrame(() => {
          if (!scope?.isConnected) return
          const search = [...scope.querySelectorAll<HTMLElement>('input[type="search"]')].find(
            input => input.getClientRects().length > 0,
          )
          const target = search ?? (scope.matches('[role="dialog"]') ? scope : undefined)
          target?.focus()
        })
      }}
    >
      {text.filters.clear}
    </Button>
  )
}
