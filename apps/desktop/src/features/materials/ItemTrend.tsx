// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { Pin } from "lucide-react"
import { useMemo, useState } from "react"
import { EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { iconTone } from "@/components/RarityChip"
import { Segmented } from "@/components/Segmented"
import { type SeriesStyle, TrendSeries } from "@/components/TrendSeries"
import { buildBuckets, type Mode, type Range } from "@/domain/trend"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatAmounts, formatDate, formatNumber } from "@/lib/format"
import { useNow } from "@/lib/useNow"
import { useMaterialHistory } from "./history"
import type { MaterialRow } from "./order"

const t = text.materials
/** Hours, months and years say little about the few weeks the kept exports cover. */
const MODES: Mode[] = ["snapshot", "day"]
const RANGES: Range[] = [7, 30, 90, "all"]
const SERIES: SeriesStyle = {
  label: t.trendCount,
  format: formatNumber,
  axis: formatAmounts,
  fill: "fill-(--accent)",
  stroke: "stroke-(--accent)",
  bg: "bg-(--accent)",
}

type Props = {
  /** The item shown; it stays while the dialog closes. */
  row: MaterialRow | undefined
  isOpen: boolean
  onClose: () => void
  /** Null for an account without a UID, whose pins could not be kept. */
  pinned: boolean | null
  onPin: (key: string) => void
}

/** An item's count over the snapshots whose export is kept, as the overview draws Mora. */
export function ItemTrend({ row, isOpen, onClose, pinned, onPin }: Props) {
  return (
    <AlertDialog isOpen={isOpen} onOpenChange={open => !open && onClose()}>
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[720px] max-w-full">
            {row && (
              <>
                <AlertDialog.Header>
                  <AlertDialog.Heading className="flex items-center gap-3">
                    <span aria-hidden className="contents">
                      <GameIcon
                        icon={row.icon}
                        label={row.name}
                        className={cn("size-8 rounded-[8px] text-[13px]", iconTone(row.rarity))}
                      />
                    </span>
                    {row.name}
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="flex flex-col gap-3 overflow-x-clip px-1 text-[13px]">
                  <Contents key={row.key} itemKey={row.key} />
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  {pinned !== null && (
                    <Button variant="tertiary" onPress={() => onPin(row.key)}>
                      <Pin aria-hidden size={16} fill={pinned ? "currentColor" : "none"} />
                      {pinned ? t.unpin : t.pin}
                    </Button>
                  )}
                  <Button variant="tertiary" slot="close">
                    {t.close}
                  </Button>
                </AlertDialog.Footer>
              </>
            )}
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

/** The granularity and range, the chart, and which snapshots it is drawn from. */
function Contents({ itemKey }: { itemKey: string }) {
  const [mode, setMode] = useState<Mode>("day")
  const [range, setRange] = useState<Range>(30)
  const [hover, setHover] = useState<number | null>(null)
  const keys = useMemo(() => [itemKey], [itemKey])
  const history = useMaterialHistory(keys)
  const now = useNow()
  const points = history.status === "ready" ? history.points.get(itemKey) : undefined
  const buckets = useMemo(
    () => (points ? buildBuckets(points, mode, range, now) : []),
    [points, mode, range, now],
  )

  if (history.status === "reading") return <p className="text-muted">{t.trendReading}</p>
  if (history.status === "failed") {
    return <Notice tone="err" title={t.trendFailed} detail={history.error} />
  }
  if (!points || points.length === 0) return <EmptyLine className="px-0">{t.trendEmpty}</EmptyLine>
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label={text.trend.granularity}
          value={mode}
          options={MODES.map(option => ({ value: option, label: text.trend.modes[option] }))}
          onPick={option => {
            setMode(option)
            setHover(null)
          }}
        />
        <LabeledSelect
          label={text.trend.range}
          value={String(range)}
          options={RANGES.map(r => ({ value: String(r), label: text.trend.ranges[r] }))}
          onChange={value => {
            const picked = RANGES.find(r => String(r) === value)
            if (picked !== undefined) setRange(picked)
            setHover(null)
          }}
        />
      </div>
      {buckets.length === 0 ? (
        <EmptyLine className="px-0">{text.trend.emptyRange}</EmptyLine>
      ) : (
        // Keyed by what is shown, so switching rises in fresh instead of the line jumping.
        // biome-ignore lint/a11y/noStaticElementInteractions: hovering only highlights a bucket; every value is also text
        <div
          key={`${mode}:${range}`}
          data-rise
          onMouseLeave={() => setHover(null)}
          className="flex"
        >
          <TrendSeries
            series={SERIES}
            buckets={buckets}
            mode={mode}
            hover={hover}
            onHover={setHover}
          />
        </div>
      )}
      {history.since !== undefined && (
        <p className="text-[12px] text-muted">
          {t.trendBasis(formatNumber(history.exports), formatDate(history.since))}
        </p>
      )}
    </>
  )
}
