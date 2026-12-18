// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { MouseEvent } from "react"
import { Delta } from "@/components/Delta"
import {
  type Bucket,
  bucketLabel,
  changeBars,
  labelBuckets,
  type Mode,
  PLOT_HEIGHT,
  PLOT_WIDTH,
  plotSeries,
} from "@/domain/trend"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDelta, signedDelta } from "@/lib/format"

/** The change bars' strip, in px. */
const STRIP = 60
const GRID = [0.5, 50.5, 99.5, 149.5].map(y => `M0 ${y}H${PLOT_WIDTH}`).join("")
const MOTION = "duration-150 ease-(--ease-out-soft) motion-reduce:transition-none"

/** How a series is named, written and coloured. */
export type SeriesStyle = {
  label: string
  format: (n: number) => string
  axis: (ticks: readonly number[]) => string[]
  /** Tailwind classes in the series' colour. */
  fill: string
  stroke: string
  bg: string
}

type Props = {
  series: SeriesStyle
  buckets: Bucket[]
  mode: Mode
  /** The hovered bucket's start, or null for the latest. */
  hover: number | null
  onHover: (at: number) => void
}

/** One series: its value, a stepped line with its area, and each bucket's change as a bar. */
export function TrendSeries({ series, buckets, mode, hover, onHover }: Props) {
  const n = buckets.length
  const hovered = hover === null ? -1 : buckets.findIndex(b => b.at === hover)
  const index = hovered === -1 ? n - 1 : hovered
  const current = buckets[index]
  if (!current) return null
  const plot = plotSeries(buckets)
  const strip = changeBars(buckets)
  const dot = plot.point(index)
  const delta = hovered === -1 ? buckets.reduce((sum, b) => sum + b.delta, 0) : current.delta
  // Columns worked out from the pointer, not an element each: hour mode has 168 of them.
  const pick = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const column = Math.floor(((event.clientX - box.left) / box.width) * n)
    const bucket = buckets[Math.min(Math.max(column, 0), n - 1)]
    if (bucket) onHover(bucket.at)
  }
  // Narrower gaps between many bars, so the gaps alone never outgrow the strip.
  const gap = n <= 60 ? 2 : n <= 120 ? 1 : 0

  return (
    <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold text-[15px]">
          <span aria-hidden className={cn("size-2.5 rounded-[3px]", series.bg)} />
          {series.label}
        </h3>
        <span className="tabular flex items-baseline gap-2">
          <span className="text-[12px] text-muted">
            {hovered === -1 ? text.trend.latest : bucketLabel(current.at, mode)}
          </span>
          <span className="font-semibold text-base">{series.format(current.value)}</span>
          <span className="text-[12px]">
            <Delta signed={signedDelta(delta)} />
            {hovered === -1 && <span className="text-muted"> {text.trend.inRange}</span>}
          </span>
        </span>
      </div>
      <div className="flex gap-2">
        <div className="tabular flex h-[150px] w-[52px] flex-none flex-col items-end justify-between text-[11px] text-muted">
          {series.axis(plot.ticks).map((label, i) => (
            <span key={plot.ticks[i]} className="leading-none">
              {label}
            </span>
          ))}
        </div>
        {/* Its width (cqw) lets the dot and the cross line move by transform, which can glide. */}
        <div
          aria-hidden
          className="@container relative h-[150px] min-w-0 flex-1"
          onMouseMove={pick}
        >
          <svg
            aria-hidden="true"
            width="100%"
            height={PLOT_HEIGHT}
            viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
            preserveAspectRatio="none"
            className="block overflow-visible"
          >
            <path
              d={GRID}
              className="fill-none stroke-(--separator)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <path d={plot.area} className={series.fill} fillOpacity={0.16} />
            <path
              d={plot.line}
              className={cn("fill-none", series.stroke)}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className={cn(
              "pointer-events-none absolute inset-y-0 left-0 w-px bg-muted transition-[opacity,transform]",
              MOTION,
              hovered === -1 ? "opacity-0" : "opacity-60",
            )}
            style={{ transform: `translateX(${dot.x * 100}cqw)` }}
          />
          <span
            className={cn(
              "pointer-events-none absolute top-0 left-0 size-2.5 rounded-full border-2 border-background transition-transform",
              MOTION,
              series.bg,
            )}
            style={{
              transform: `translate(calc(${dot.x * 100}cqw - 5px), ${dot.y * PLOT_HEIGHT - 5}px)`,
            }}
          />
        </div>
      </div>
      <div className="flex items-baseline justify-between pl-[60px] text-[12px] text-muted">
        <span>{text.trend.change[mode]}</span>
        <span className="tabular">{text.trend.max(formatDelta(strip.gain))}</span>
      </div>
      <div className="flex gap-2">
        <div className="w-[52px] flex-none" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div
            aria-hidden
            className="relative flex h-[60px]"
            style={{ columnGap: gap }}
            onMouseMove={pick}
          >
            <span
              className="absolute inset-x-0 h-px bg-(--separator)"
              style={{ top: Math.min(strip.zero * STRIP, STRIP - 1) }}
            />
            {strip.bars.map((bar, i) => (
              <span
                key={bar.at}
                className={cn(
                  "relative min-w-0 flex-1 self-start transition-opacity",
                  MOTION,
                  series.bg,
                  bar.loss ? "rounded-b-[3px]" : "rounded-t-[3px]",
                )}
                style={{
                  marginTop: bar.top * STRIP,
                  height: bar.height * STRIP,
                  opacity: (bar.loss ? 0.5 : 1) * (hovered === -1 || hovered === i ? 1 : 0.4),
                }}
              />
            ))}
          </div>
          <div className="tabular flex justify-between text-[11px] text-muted">
            {labelBuckets(buckets).map(bucket => (
              <span key={bucket.at}>{bucketLabel(bucket.at, mode)}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
