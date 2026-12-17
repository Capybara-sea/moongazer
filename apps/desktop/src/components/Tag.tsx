// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { HTMLAttributes } from "react"
import { cn } from "@/lib/cn"

export type TagTone = "default" | "accent" | "ok" | "warn" | "err" | "gold" | "purple" | "fate"

export interface TagStyle {
  tone?: TagTone
  /** Transparent with a thin border, for the plain state among colored tags. */
  outline?: boolean
  /** Text only, without padding or fill. */
  plain?: boolean
  /** The smaller size inside a pull's cell (10 px, 15 px high). */
  small?: boolean
}

const TONES: Record<TagTone, string> = {
  default: "bg-surface-secondary text-muted",
  accent: "bg-(--accent-soft) text-(--accent-text)",
  ok: "bg-[color-mix(in_srgb,var(--ok)_18%,transparent)] text-(--ok)",
  warn: "bg-[color-mix(in_srgb,var(--warn)_16%,transparent)] text-(--warn)",
  err: "bg-[color-mix(in_srgb,var(--err)_16%,transparent)] text-(--err)",
  gold: "bg-(--gold-bg) text-(--gold-fg)",
  purple: "bg-(--purple-bg) text-(--purple-fg)",
  fate: "bg-linear-to-br from-(--fate-bg-from) to-(--fate-bg-to) text-(--fate-fg)",
}

/** The Kit's small tag (radius 6, 11 px); for elements such as Tip that take a class. */
export function tagClass({ tone = "default", outline, plain, small }: TagStyle = {}) {
  return cn(
    "inline-flex flex-none items-center whitespace-nowrap rounded-[6px]",
    small ? "h-[15px] px-1 text-[10px] leading-[15px]" : "px-1.5 py-px text-[11px] leading-4",
    plain
      ? "px-0 text-muted"
      : outline
        ? "text-muted shadow-[inset_0_0_0_1px_var(--border)]"
        : TONES[tone],
  )
}

export function Tag({
  tone,
  outline,
  plain,
  small,
  className,
  ...rest
}: TagStyle & HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn(tagClass({ tone, outline, plain, small }), className)} {...rest} />
}
