// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { Bar } from "@/components/Bar"
import { RollingNumber } from "@/components/RollingNumber"
import { Tip } from "@/components/Tip"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"

type Props = {
  label: ReactNode
  value: number | string
  /** Written "/ of" after the value. */
  of?: number
  unit?: string
  /** How full its bar is, 0 to 1; no bar when missing. */
  bar?: number
  gold?: boolean
  /** Shown when the pointer rests on it. */
  tip?: string | undefined
  /** Under the value in place of a bar. */
  children?: ReactNode
}

const TILE =
  "glass flex w-[150px] flex-col gap-0.5 rounded-[12px] border border-border bg-surface px-3 py-2"

/**
 * One of a page's counts, in its header's slot, four at most; all of them one width, a row one
 * height.
 */
export function StatTile({ label, value, of, unit, bar, gold, tip, children }: Props) {
  const body = (
    <>
      <span className="text-[12px] text-muted">{label}</span>
      <span className={cn("font-semibold text-base tabular", gold && "text-(--gold-fg)")}>
        {typeof value === "number" ? (
          <RollingNumber value={value} />
        ) : (
          <RollingNumber text={value} />
        )}
        {(of !== undefined || unit) && (
          <span className="font-normal text-[13px] text-muted">
            {of !== undefined && ` / ${formatNumber(of)}`}
            {unit && ` ${unit}`}
          </span>
        )}
      </span>
      {/* At the bottom, so the bars of a row line up when a label takes two lines. */}
      {(bar !== undefined || children) && (
        <div className="mt-auto pt-1">
          {bar !== undefined && <Bar value={bar} tone={gold ? "gold" : "accent"} className="h-1" />}
          {children}
        </div>
      )}
    </>
  )
  return tip ? (
    <Tip as="div" content={tip} className={TILE}>
      {body}
    </Tip>
  ) : (
    <div className={TILE}>{body}</div>
  )
}
