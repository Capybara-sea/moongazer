// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { text } from "@/i18n"

type Props = {
  title: string
  /** Beside the title: info pills, outlined S28 buttons with the btn-pill class. */
  extra?: ReactNode
  /** The gray line under the title: counts, or a SnapshotLine. */
  sub?: ReactNode
  /** On the right, one kind of thing only: the page's tabs, buttons, StatTiles or countdowns. */
  slot?: ReactNode
  /** On a sub-page, the page above it, which the title's breadcrumb goes back to. */
  parent?: { label: string; onPress: () => void }
}

/**
 * A page's header: the title, a gray line under it and one slot on the right. On a sub-page the
 * title is a breadcrumb, "parent › title". The line keeps its height when it says nothing, so the
 * title stays put as it comes and goes.
 */
export function PageHeader({ title, extra, sub, slot, parent }: Props) {
  return (
    <div className="flex min-h-11 flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {parent && (
            <>
              <button
                type="button"
                aria-label={text.page.back(parent.label)}
                onClick={parent.onPress}
                className="cursor-pointer rounded-[6px] text-[20px] text-muted leading-[1.3] transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) focus-visible:outline-offset-2 motion-reduce:transition-none"
              >
                {parent.label}
              </button>
              <ChevronRight aria-hidden className="size-4 flex-none text-muted" />
            </>
          )}
          <h1 className="font-semibold text-[20px] leading-[1.3]">{title}</h1>
          {extra}
        </div>
        <div className="min-h-[18px] text-[12px] text-muted tabular">{sub}</div>
      </div>
      {slot && <div className="flex flex-wrap items-stretch gap-2">{slot}</div>}
    </div>
  )
}
