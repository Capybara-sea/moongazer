// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { PIECE_CAP } from "@/domain/artifactMark"
import { cn } from "@/lib/cn"

type Props = {
  /** The score the bar is drawn to. */
  score: number
  /** The score it is read against, drawn as a line: that of the piece or pieces worn now. */
  mark?: number
  /** For a piece below its highest level: the lowest and highest it can end at, drawn lighter. */
  range?: { low: number; high: number }
  /** The score at the bar's end: the most one piece can score unless given. */
  scale?: number
  /** Sets the height, 8 px unless given. */
  className?: string
}

const share = (value: number, scale: number) => `${Math.min(Math.max(value / scale, 0), 1) * 100}%`

/**
 * A score as a bar with the score to beat as a line across it: what lies past the line is
 * green, so a piece that beats the one worn shows at a glance. The numbers stand beside it.
 */
export function ScoreBullet({ score, mark, range, scale = PIECE_CAP, className }: Props) {
  const base = mark === undefined ? score : Math.min(score, mark)
  return (
    <span
      aria-hidden
      className={cn("relative block h-2 rounded-full bg-(--field-border)", className)}
    >
      {range && (
        <span
          className="absolute inset-y-0 rounded-full bg-[color-mix(in_srgb,var(--accent)_45%,transparent)]"
          style={{
            left: share(range.low, scale),
            right: `calc(100% - ${share(range.high, scale)})`,
          }}
        />
      )}
      {score > base && (
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-(--ok)"
          style={{ width: share(score, scale) }}
        />
      )}
      <span
        className="absolute inset-y-0 left-0 rounded-full bg-accent"
        style={{ width: share(base, scale) }}
      />
      {mark !== undefined && (
        <span
          className="-inset-y-[3px] absolute w-0.5 rounded-full bg-foreground"
          style={{ left: `calc(${share(mark, scale)} - 1px)` }}
        />
      )}
    </span>
  )
}
