// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { Panel } from "@/components/Panel"
import { Segmented } from "@/components/Segmented"

/** The settings page's rows, which the welcome guide uses too. */

/** The outlined button a row ends with. */
export const ROW_BUTTON = "flex-none gap-1.5 px-3.5 font-normal text-[13px]"

type SectionProps = {
  title: string
  /** For links straight to it: #/settings/<link>. */
  link?: string
  children: ReactNode
}

export function Section({ title, link, children }: SectionProps) {
  return (
    <Panel aria-label={title} data-link={link} className="scroll-mt-6 gap-0 pt-4 pb-1.5">
      <h2 className="mb-1.5 font-semibold text-[15px]">{title}</h2>
      {children}
    </Panel>
  )
}

type RowProps = {
  title: string
  hint: string
  /** A line under the hint, such as a progress. */
  detail?: ReactNode
  error?: string | null
  children?: ReactNode
}

export function Row({ title, hint, detail, error, children }: RowProps) {
  return (
    <div className="flex items-center justify-between gap-6 border-(--separator) border-t py-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{title}</span>
        <span className="text-[12px] text-muted">{hint}</span>
        {detail && <span className="text-[12px] text-muted tabular-nums">{detail}</span>}
        {error && <span className="select-text text-[12px] text-(--err)">{error}</span>}
      </div>
      {children}
    </div>
  )
}

type SegmentsProps<T extends string> = {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  /** `from` is the picked button's bounding box. */
  onPick: (value: T, from: DOMRect) => void
  /** Under the label. */
  hint?: string
  /** Under the label; the options are disabled when given. */
  disabledHint?: string
}

/** A row picking one of a few options. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onPick,
  hint,
  disabledHint,
}: SegmentsProps<T>) {
  return (
    <div className="flex items-center justify-between gap-6 border-(--separator) border-t py-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{label}</span>
        {(disabledHint ?? hint) && (
          <span className="text-[12px] text-muted">{disabledHint ?? hint}</span>
        )}
      </div>
      <Segmented
        label={label}
        value={value}
        options={options}
        onPick={onPick}
        disabled={disabledHint !== undefined}
      />
    </div>
  )
}
