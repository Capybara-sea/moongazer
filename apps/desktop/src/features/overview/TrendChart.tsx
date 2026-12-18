// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo, useState } from "react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import { Segmented } from "@/components/Segmented"
import { type SeriesStyle, TrendSeries } from "@/components/TrendSeries"
import { buildBuckets, type Currency, currencyPoints, type Mode, type Range } from "@/domain/trend"
import { text } from "@/i18n"
import type { Snapshot } from "@/lib/backend"
import { formatAmount, formatAmounts, formatNumber } from "@/lib/format"
import { useNow } from "@/lib/useNow"

const MODES: Mode[] = ["snapshot", "hour", "day", "month", "year"]
const CURRENCIES: Currency[] = ["mora", "primogems"]
const RANGES: Range[] = [7, 30, 90, "all"]
const HOUR_RANGES: Range[] = [7]
const SERIES: Record<Currency, SeriesStyle> = {
  mora: {
    label: text.tiles.mora,
    format: formatAmount,
    axis: formatAmounts,
    fill: "fill-(--c-mora)",
    stroke: "stroke-(--c-mora)",
    bg: "bg-(--c-mora)",
  },
  primogems: {
    label: text.tiles.primogems,
    format: formatNumber,
    axis: (ticks: readonly number[]) => ticks.map(formatNumber),
    fill: "fill-(--c-primo)",
    stroke: "stroke-(--c-primo)",
    bg: "bg-(--c-primo)",
  },
}

/** Mora and Primogems over time. Only summaries are used, so the whole history counts. */
export function TrendChart({ snapshots }: { snapshots: Snapshot[] }) {
  const [mode, setMode] = useState<Mode>("day")
  const [range, setRange] = useState<Range>(30)
  /** The hovered bucket's start, shared by both charts. */
  const [hover, setHover] = useState<number | null>(null)
  const now = useNow()
  const buckets = useMemo(
    () => ({
      mora: buildBuckets(currencyPoints(snapshots, "mora"), mode, range, now),
      primogems: buildBuckets(currencyPoints(snapshots, "primogems"), mode, range, now),
    }),
    [snapshots, mode, range, now],
  )
  const hasData = snapshots.some(s => s.summary.mora !== null || s.summary.primogems !== null)
  const ranged = mode !== "month" && mode !== "year"
  const shownRange = mode === "hour" ? 7 : range

  return (
    <Panel aria-label={text.trend.title} className="gap-4 px-4.5 pt-4 pb-4.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-[15px]">{text.trend.title}</h2>
        {hasData && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label={text.trend.granularity}
              value={mode}
              options={MODES.map(option => ({ value: option, label: text.trend.modes[option] }))}
              onPick={option => {
                setMode(option)
                setHover(null)
              }}
            />
            {ranged && (
              <LabeledSelect
                label={text.trend.range}
                value={String(shownRange)}
                options={(mode === "hour" ? HOUR_RANGES : RANGES).map(r => ({
                  value: String(r),
                  label: text.trend.ranges[r],
                }))}
                onChange={value => {
                  const picked = RANGES.find(r => String(r) === value)
                  if (picked !== undefined) setRange(picked)
                  setHover(null)
                }}
              />
            )}
          </div>
        )}
      </div>
      {buckets.mora.length === 0 && buckets.primogems.length === 0 ? (
        <p className="text-[13px] text-muted">
          {hasData ? text.trend.emptyRange : text.trend.empty}
        </p>
      ) : (
        // Keyed by what is shown, so switching rises in fresh instead of the lines jumping.
        // biome-ignore lint/a11y/noStaticElementInteractions: hovering only highlights a bucket; every value is also text
        <div
          key={ranged ? `${mode}:${shownRange}` : mode}
          data-rise
          onMouseLeave={() => setHover(null)}
          className="flex flex-wrap gap-6"
        >
          {CURRENCIES.map(currency => (
            <TrendSeries
              key={currency}
              series={SERIES[currency]}
              buckets={buckets[currency]}
              mode={mode}
              hover={hover}
              onHover={setHover}
            />
          ))}
        </div>
      )}
    </Panel>
  )
}
