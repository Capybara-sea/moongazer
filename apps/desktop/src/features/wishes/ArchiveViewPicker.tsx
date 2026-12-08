// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  ChartBar,
  ChartNoAxesColumnIncreasing,
  Columns3,
  Grid2X2,
  type LucideIcon,
} from "lucide-react"
import type { ReactNode } from "react"
import { text } from "@/i18n"
import type { ArchiveLayout, OdeLayout } from "./archivePresentation"

const icons = {
  sequence: ChartNoAxesColumnIncreasing,
  grid: Grid2X2,
  bars: ChartBar,
  strip: Columns3,
}

/** Each pool keeps its own display preference; the collapse control belongs to the same toolbar. */
export function ArchiveViewPicker<T extends ArchiveLayout | OdeLayout>({
  layouts,
  selected,
  onSelect,
  children,
}: {
  layouts: readonly T[]
  selected: T
  onSelect: (value: T) => void
  children?: ReactNode
}) {
  const a = text.wishes.archive
  return (
    <fieldset className="wish-layout-tools" aria-label={a.layout}>
      {layouts.map(value => {
        const Icon: LucideIcon = icons[value]
        return (
          <button
            key={value}
            type="button"
            aria-label={a[value]}
            title={a[value]}
            aria-pressed={value === selected}
            onClick={() => onSelect(value)}
          >
            <Icon aria-hidden size={16} />
          </button>
        )
      })}
      {children}
    </fieldset>
  )
}
