// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronLeft, ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { Tip } from "./Tip"

const t = text.pager
const BUTTON =
  "mg-press flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-[8px] px-2 text-[13px] tabular transition-colors duration-150 ease-(--ease-out-soft) disabled:cursor-default disabled:opacity-40 motion-reduce:transition-none"

/** A page number (0-based), or a gap between the numbers shown. */
export type PageItem = number | "gap"

/**
 * The page numbers a pager shows for `pages` pages at `current`: the first,
 * the last and the ones next to the current, with a gap for each run left
 * out. A gap that would stand for one page shows that page instead.
 */
export function pageItems(current: number, pages: number): PageItem[] {
  const shown = new Set([0, pages - 1, current - 1, current, current + 1])
  const items: PageItem[] = []
  for (let page = 0; page < pages; page++) {
    const near = shown.has(page)
    const lone = !near && shown.has(page - 1) && shown.has(page + 1)
    if (near || lone) items.push(page)
    else if (items.at(-1) !== "gap") items.push("gap")
  }
  return items
}

type Props = {
  page: number
  pages: number
  onPage: (page: number) => void
  /** Solid, without glass: a dialog animates its opacity and blur, which would cut glass off. */
  inDialog?: boolean
}

/**
 * Previous, the page numbers and next, held at the bottom of the window while
 * the list scrolls; nothing for a single page. Pages count from 0 here and
 * from 1 on screen.
 */
export function Pager({ page, pages, onPage, inDialog }: Props) {
  if (pages <= 1) return null
  // A gap is keyed by the page before it: gaps never sit side by side.
  let before = -1
  const step = (to: number, label: string, icon: ReactNode) => (
    <Tip content={label} className="contents">
      <button
        type="button"
        aria-label={label}
        disabled={to < 0 || to >= pages}
        onClick={() => onPage(to)}
        className={cn(BUTTON, "enabled:hover:before:bg-default/60")}
      >
        {icon}
      </button>
    </Tip>
  )
  return (
    <nav
      aria-label={t.label}
      className={cn(
        "sticky bottom-3 z-10 flex flex-wrap items-center gap-1 self-center rounded-[12px] border border-border p-1.5 shadow-(--pop-shadow)",
        inDialog ? "bg-(--overlay)" : "glass bg-(--overlay-glass,var(--overlay))",
      )}
    >
      {step(page - 1, t.previous, <ChevronLeft aria-hidden className="size-4" />)}
      {pageItems(page, pages).map(item => {
        if (item === "gap") {
          return (
            <span key={`gap-${before}`} aria-hidden className="w-6 text-center text-muted">
              …
            </span>
          )
        }
        before = item
        return (
          <button
            key={item}
            type="button"
            aria-label={t.page(item + 1)}
            aria-current={item === page ? "page" : undefined}
            onClick={() => onPage(item)}
            className={cn(
              BUTTON,
              item === page
                ? "font-semibold text-accent-foreground before:bg-accent"
                : "hover:before:bg-default/60",
            )}
          >
            {item + 1}
          </button>
        )
      })}
      {step(page + 1, t.next, <ChevronRight aria-hidden className="size-4" />)}
      <span className="px-2 text-[12px] text-muted tabular">{t.position(page + 1, pages)}</span>
    </nav>
  )
}
