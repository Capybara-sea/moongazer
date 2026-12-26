// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronRight } from "lucide-react"
import { cn } from "@/lib/cn"

type Props = { label: string; onPress: () => void; arrow?: boolean }

/**
 * "label ›" in accent text, at a card's top right, opening the page with the rest. Without the
 * arrow it toggles in place (show all / fewer).
 */
export function LinkButton({ label, onPress, arrow = true }: Props) {
  return (
    <Button
      variant="ghost"
      onPress={onPress}
      className={cn("btn-s min-w-0 flex-none gap-0.5 text-(--accent-text)", arrow && "pr-1.5")}
    >
      {label}
      {/* Sized by class: the button sets its icons to 16 px. */}
      {arrow && <ChevronRight aria-hidden className="size-3.5" />}
    </Button>
  )
}
