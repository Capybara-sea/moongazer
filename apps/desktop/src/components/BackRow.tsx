// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronLeft } from "lucide-react"
import type { ReactNode } from "react"
import { text } from "@/i18n"

type Props = {
  /** The page it goes back to, as the menu names it. */
  label: string
  onPress: () => void
  /** At the row's right end, such as the previous and next buttons. */
  children?: ReactNode
}

/** "‹ label" above a sub-page's header, back to the page above it. */
export function BackRow({ label, onPress, children }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button
        variant="ghost"
        aria-label={text.page.back(label)}
        onPress={onPress}
        className="btn-s min-w-0 gap-0.5 pr-2.5 pl-1 text-muted hover:text-foreground"
      >
        <ChevronLeft aria-hidden />
        {label}
      </Button>
      {children}
    </div>
  )
}
