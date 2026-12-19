// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { SlidersHorizontal } from "lucide-react"
import type { ReactNode } from "react"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"

type Props = {
  /** The button's text, "Show" unless given, such as "Show · 3 hidden". */
  label?: string
  /** The popover's heading and name; without it the button's text names it. */
  title?: string
  /** A line under the heading. */
  note?: string
  children: ReactNode
}

/** A list page's one button for what it shows, in its toolbar after the sort. */
export function ShowSettings({ label = text.page.show, title, note, children }: Props) {
  return (
    <Popover>
      <Button variant="tertiary" className="min-w-0 flex-none gap-1.5">
        <SlidersHorizontal aria-hidden />
        {label}
      </Button>
      <Popover.Content
        placement="bottom end"
        offset={6}
        className="pop w-[320px] max-w-[calc(100vw-32px)]"
      >
        <Popover.Dialog
          aria-label={title ?? label}
          className="pop-pad gap-0 p-4 text-[13px] outline-none"
        >
          {title && <h3 className="font-semibold">{title}</h3>}
          {note && <p className="mt-0.5 mb-2 text-[12px] text-muted">{note}</p>}
          {children}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}

type OptionProps = {
  name: string
  hint?: string
  on: boolean
  onChange: (on: boolean) => void
}

/** A switch in ShowSettings, with its name and a gray hint. */
export function ShowOption({ name, hint, on, onChange }: OptionProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="flex min-w-0 flex-col">
        <span>{name}</span>
        {hint && <span className="text-[12px] text-muted">{hint}</span>}
      </span>
      <Switch checked={on} label={name} onChange={onChange} />
    </div>
  )
}
