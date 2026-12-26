// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ArrowRight } from "lucide-react"
import { text } from "@/i18n"
import type { OverlayCard } from "@/lib/backend/enhancement"
import { cn } from "@/lib/cn"

const t = text.loadouts

export function UpgradeProgress({ card, inGame }: { card: OverlayCard; inGame: boolean }) {
  const scores = [
    [t.overlayScore, card.current],
    [t.trackingDelta, card.gain],
    [t.expected, card.expected],
    [t.overlayChance, card.chance],
  ]
  return (
    <div
      className={cn(
        "flex flex-col justify-center gap-[0.8em]",
        inGame ? "min-h-[20cqw]" : "min-h-[54cqw]",
      )}
    >
      <div className="flex items-center gap-[0.65em]">
        <span className="shrink-0 font-semibold text-(--accent-text)">{card.title}</span>
        <h3 className="min-w-0 flex-1 text-balance font-semibold text-[1.32em]">{card.headline}</h3>
        <span className="text-right font-semibold text-[1.12em]">{card.main}</span>
      </div>
      <div
        className={cn(
          "grid gap-x-[1.25em] gap-y-[0.42em] rounded-[0.84em] bg-surface-secondary px-[0.9em] py-[0.66em]",
          inGame && "grid-cols-2",
        )}
      >
        {card.stats.map((stat, i) => {
          const at = stat.lastIndexOf(" +")
          const old = card.tracking?.[i]
          return (
            <div key={stat} className="flex items-center justify-end gap-[0.45em]">
              <span className="mr-auto text-balance text-muted">{stat.slice(0, at)}</span>
              {old && (
                <span className="inline-flex shrink-0 items-center gap-[0.24em] text-[0.92em] text-muted">
                  {old}
                  <ArrowRight className="size-[1em]" />
                </span>
              )}
              <strong className={cn("shrink-0 font-semibold text-[1.21em]", old && "text-(--ok)")}>
                {stat.slice(at)}
              </strong>
            </div>
          )
        })}
      </div>
      {card.current && (
        <div className="grid grid-cols-4 items-end gap-[0.6em]">
          {scores.map(([label, value], i) => (
            <div key={label} className="flex flex-col gap-[0.22em] text-center">
              <span className="text-balance text-[0.9em] text-muted">{label}</span>
              <strong
                className={cn(
                  "font-semibold text-[1.28em]",
                  i === 0 && "text-[1.55em] text-(--accent-text)",
                  i === 1 && value?.startsWith("+") && "text-(--ok)",
                )}
              >
                {value}
              </strong>
            </div>
          ))}
        </div>
      )}
      {card.reference && (
        <p
          className={cn(
            "text-right text-[0.94em] text-muted",
            card.reference === t.overlayWrongSet && "font-semibold text-(--warn)",
          )}
        >
          {card.reference}
        </p>
      )}
    </div>
  )
}
