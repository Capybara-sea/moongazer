// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Bucket, PLOT_HEIGHT, PLOT_WIDTH, plotSeries } from "@/domain/trend"
import { cn } from "@/lib/cn"
import { formatAmounts } from "@/lib/format"

/**
 * The trend as a small line without axes, as wide as its box and 36 px high;
 * ringed dots mark its highest and lowest points, with their counts above and
 * below, so the box needs room for them there.
 */
export function Sparkline({ buckets }: { buckets: readonly Bucket[] }) {
  const values = buckets.map(b => b.value)
  const { line, point } = plotSeries([...buckets])
  const high = values.indexOf(Math.max(...values))
  const low = values.indexOf(Math.min(...values))
  const [highLabel = "", lowLabel = ""] = formatAmounts([values[high] ?? 0, values[low] ?? 0])
  return (
    <span aria-hidden className="relative block h-9 w-full">
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path
          d={line}
          className="fill-none stroke-(--accent)"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {values[high] !== values[low] && (
        <>
          <Extreme at={point(high)} label={highLabel} above />
          <Extreme at={point(low)} label={lowLabel} above={false} />
        </>
      )}
    </span>
  )
}

type ExtremeProps = { at: { x: number; y: number }; label: string; above: boolean }

/** A ringed dot on the line, its count above or below it, kept inside the line's width. */
function Extreme({ at, label, above }: ExtremeProps) {
  const align = at.x < 0.25 ? "left-0" : at.x > 0.75 ? "right-0" : "left-1/2 -translate-x-1/2"
  return (
    <>
      <span
        className="absolute flex size-2.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-(--accent) bg-surface"
        style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
      >
        <span className="size-1 rounded-full bg-foreground" />
      </span>
      <span
        className={cn(
          "tabular absolute whitespace-nowrap text-[10px] text-muted leading-none",
          align,
          above ? "-translate-y-[calc(100%+4px)]" : "translate-y-1",
        )}
        style={{ top: `${at.y * 100}%` }}
      >
        {label}
      </span>
    </>
  )
}
