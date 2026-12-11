// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { RollingNumber } from "@/components/RollingNumber"
import { formatNumber } from "@/lib/format"

/** Where the two counts go in the text (shown first); each rolls on its own. */
const SHOWN = "\u0000"
const TOTAL = "\u0001"

type Props = {
  shown: number
  total: number
  /** The largest total it comes to show, when the total changes too (views of one page). */
  widest?: number
  format: (shown: string, total: string) => string
}

/**
 * "Shown N / total" for a filtered list. It keeps the width the text has with
 * everything shown, so the toolbar around it stays put as the filters change.
 */
export function ShownCount({ shown, total, widest = total, format }: Props) {
  const all = formatNumber(widest)
  const [before, rest = ""] = format(SHOWN, TOTAL).split(SHOWN)
  const [between, after] = rest.split(TOTAL)
  return (
    <span className="inline-grid text-[12px] text-muted tabular">
      <span aria-hidden className="invisible col-start-1 row-start-1">
        {format(all, all)}
      </span>
      <span className="col-start-1 row-start-1 text-right">
        {before}
        <RollingNumber value={shown} />
        {between}
        <RollingNumber value={total} />
        {after}
      </span>
    </span>
  )
}
