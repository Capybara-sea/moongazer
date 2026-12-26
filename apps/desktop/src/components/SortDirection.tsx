// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react"
import { Tip } from "@/components/Tip"
import { text } from "@/i18n"

const t = text.page

/** After a sort select: which way the list runs, turned around on each press. */
export function SortDirection({
  desc,
  onChange,
}: {
  desc: boolean
  onChange: (desc: boolean) => void
}) {
  const name = t.sortOrder(desc ? t.sortDesc : t.sortAsc)
  return (
    <Tip content={name} className="contents">
      <Button
        variant="outline"
        isIconOnly
        aria-label={name}
        onPress={() => onChange(!desc)}
        className="flex-none"
      >
        {desc ? <ArrowDownWideNarrow aria-hidden /> : <ArrowUpNarrowWide aria-hidden />}
      </Button>
    </Tip>
  )
}
