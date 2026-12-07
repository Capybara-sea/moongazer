// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CircleAlert, CircleCheck, Info, type LucideIcon, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/cn"

export type NoticeTone = "info" | "ok" | "warn" | "err"

const ICON: Record<NoticeTone, LucideIcon> = {
  info: Info,
  ok: CircleCheck,
  warn: TriangleAlert,
  err: CircleAlert,
}

const ICON_COLOR: Record<NoticeTone, string> = {
  info: "text-(--info)",
  ok: "text-(--ok)",
  warn: "text-(--warn)",
  err: "text-(--err)",
}

/** Amber bars get an amber edge and a faint amber fill. */
const LOOK: Record<NoticeTone, string> = {
  info: "border-border bg-surface",
  ok: "border-border bg-surface",
  warn: "border-(--warn)/45 bg-[color-mix(in_oklab,var(--warn)_9%,var(--surface))]",
  err: "border-border bg-surface",
}

type Props = {
  /** Left out for a bar that is a single grey line. */
  title?: string
  detail?: string
  tone?: NoticeTone
  /** Buttons at the right end. */
  actions?: ReactNode
}

/** A bar that says why a page has nothing to show or what to mind: a note, done, a warning or an error. */
export function Notice({ title, detail, tone = "info", actions }: Props) {
  const Icon = ICON[tone]
  return (
    <section
      role="status"
      aria-label={title ?? detail}
      className={cn(
        "glass flex flex-wrap items-start gap-3 rounded-[18px] border px-4 py-3 text-[13px]",
        LOOK[tone],
      )}
    >
      <Icon aria-hidden className={cn("mt-1 size-4 flex-none", ICON_COLOR[tone])} />
      <div className="flex min-w-0 flex-[1_1_200px] flex-col">
        {title && <h2 className="font-medium text-[14px] leading-6">{title}</h2>}
        {detail && <p className={cn("select-text text-muted", !title && "leading-6")}>{detail}</p>}
      </div>
      {actions && <div className="flex gap-2 self-center">{actions}</div>}
    </section>
  )
}
