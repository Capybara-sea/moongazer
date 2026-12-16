// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatDate, formatTimeWithSeconds } from "@/lib/format"

/** A pull's hover text: the item with its mark, if any, and when it was pulled to the second. */
export function PullTip({ name, time, mark }: { name: string; time: number; mark?: string }) {
  return (
    <span className="flex flex-col">
      <span>{mark ? `${name} · ${mark}` : name}</span>
      <span className="text-muted tabular">
        {formatDate(time)} {formatTimeWithSeconds(time)}
      </span>
    </span>
  )
}
