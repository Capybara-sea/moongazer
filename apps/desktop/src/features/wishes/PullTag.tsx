// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Tag } from "@/components/Tag"
import type { Tag as PullTagKey } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { TAG_TONES } from "./items"

const t = text.wishes.tags

/** How the pool cards mark a five-star: Radiance, or UP for any other featured one; a lost 50/50 not at all. */
function markOf(tag: PullTagKey | undefined): "radiance" | "up" | undefined {
  if (!tag || tag === "lost") return undefined
  return tag === "radiance" ? "radiance" : "up"
}

/** A five-star's mark in words, for its tip. */
export function markText(tag: PullTagKey | undefined) {
  const mark = markOf(tag)
  return mark && t[mark]
}

export function PullTag({ tag }: { tag?: PullTagKey }) {
  const mark = markOf(tag)
  if (!mark) return null
  return (
    <Tag small {...(mark === "radiance" ? TAG_TONES.radiance : { tone: "accent" })}>
      {t[mark]}
    </Tag>
  )
}

/** The mark on the corner of a grid icon, solid so it reads on any picture; only inside .pool-deck, for its gold. */
export function PullBadge({ tag }: { tag?: PullTagKey }) {
  const mark = markOf(tag)
  if (!mark) return null
  return (
    <b
      className={cn(
        "absolute top-0 right-0 rounded-tr-[8px] rounded-bl-[6px] px-1 font-semibold text-[10px] leading-[15px]",
        mark === "radiance" ? "bg-(--deck-gold) text-black/85" : "bg-accent text-(--on-accent)",
      )}
    >
      {mark === "radiance" ? t.radianceShort : t.up}
    </b>
  )
}
