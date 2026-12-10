// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatDate, formatTimeWithSeconds } from "@/lib/format"

/** A pull's hover text: the item, and when it was pulled to the second. */
export function PullTip({ name, time }: { name: string; time: number }) {
  return (
    <span className="flex flex-col">
      <span>{name}</span>
      <span className="text-muted tabular">
        {formatDate(time)} {formatTimeWithSeconds(time)}
      </span>
    </span>
  )
}
