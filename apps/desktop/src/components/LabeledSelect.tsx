// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ListBox, Select } from "@heroui/react"
import { ChevronDown } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import { cn } from "@/lib/cn"
import { motionAllowed } from "@/lib/motion"
import { usePickHold } from "@/lib/usePickHold"
import { TickMark } from "./CheckboxField"
import { MenuHighlight } from "./MenuHighlight"

/** How long a select's old value takes to leave (controls.css). */
const VALUE_LEAVE_MS = 400

type Option = {
  value: string
  label: string
  /**
   * Shown before the label in the list and, when picked, in the trigger. It
   * fills a rounded box of 24 px in the list and 22 px in the trigger, so give
   * it size-full. Options without one keep the space in the list when others
   * have one, so the labels line up.
   */
  icon?: ReactNode
  /** Muted text at the end of the row, such as a count. */
  hint?: string
}

type Props = {
  label: string
  /** Shown in the frame instead of the label, which still names the select. */
  mark?: ReactNode
  value: string
  options: readonly Option[]
  onChange: (value: string) => void
  isDisabled?: boolean
  /** A fixed width, for options of very different lengths: the select would change size with each pick. */
  className?: string
}

/**
 * A select with its muted label inside the same frame, as in "Sort [Level v]".
 * HeroUI's, not the native one, whose list ignores the theme and the glass.
 */
export function LabeledSelect({
  label,
  mark,
  value,
  options,
  onChange,
  isDisabled,
  className,
}: Props) {
  const picked = options.find(option => option.value === value)
  const icons = options.some(option => option.icon)
  const hold = usePickHold()
  return (
    <Select
      aria-label={label}
      isDisabled={isDisabled}
      value={value}
      isOpen={hold.isOpen}
      onOpenChange={hold.onOpenChange}
      onChange={key => {
        if (key === null) return
        hold.pick()
        onChange(String(key))
      }}
      className={cn("group", className)}
    >
      <Select.Trigger className="h-9 items-center group-data-open:border-(--accent) gap-1.5 rounded-[9px] py-0 pr-2 pl-2.5 text-[13px] shadow-none">
        {mark ?? <span className="text-muted">{label}</span>}
        {picked?.icon && (
          <span className="flex size-[22px] flex-none overflow-hidden rounded-[5px]">
            {picked.icon}
          </span>
        )}
        {/* Only the label: by default the value repeats the whole row, hint included. */}
        <Select.Value className="min-w-0 flex-1 text-left text-[13px] text-foreground">
          <SwapValue value={picked?.label ?? ""} />
        </Select.Value>
        <ChevronDown
          aria-hidden
          className="mg-chev size-3.5 flex-none text-muted group-data-open:rotate-180"
        />
      </Select.Trigger>
      <Select.Popover
        placement="bottom end"
        maxHeight={360}
        className="pop pop--menu min-w-[max(9rem,var(--trigger-width))]"
      >
        <MenuHighlight />
        <ListBox>
          {options.map(option => (
            <ListBox.Item
              key={option.value}
              id={option.value}
              textValue={option.label}
              className="gap-2.5 rounded-[6px] text-[13px]"
            >
              {option.icon ? (
                <span className="flex size-6 flex-none overflow-hidden rounded-[6px]">
                  {option.icon}
                </span>
              ) : (
                icons && <span aria-hidden className="size-6 flex-none" />
              )}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.hint && (
                <span className="flex-none text-[12px] text-muted tabular">{option.hint}</span>
              )}
              <OptionTick />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  )
}

/** A select list's tick, drawn on the picked option. */
export function OptionTick() {
  return (
    <ListBox.ItemIndicator>
      <TickMark className="size-4 [stroke-width:2]" />
    </ListBox.ItemIndicator>
  )
}

type Slot = { text: string; key: number }

/**
 * A select's shown value. A new one rises in as the old one leaves upwards,
 * out of the layout so the trigger fits the new one at once; with motion off
 * it is just replaced.
 */
export function SwapValue({ value }: { value: string }) {
  const [shown, setShown] = useState<{ now: Slot; old: Slot | null }>({
    now: { text: value, key: 0 },
    old: null,
  })
  if (shown.now.text !== value) {
    const now = { text: value, key: shown.now.key + 1 }
    setShown({ now, old: motionAllowed() ? shown.now : null })
  }
  useEffect(() => {
    if (!shown.old) return
    const timer = setTimeout(() => setShown(s => ({ ...s, old: null })), VALUE_LEAVE_MS)
    return () => clearTimeout(timer)
  }, [shown.old])
  // Entering only while the old one leaves: a page shown again would replay it.
  return (
    <span className="mg-vals max-w-full">
      <span key={shown.now.key} className={cn("truncate", shown.old && "is-entering")}>
        {shown.now.text}
      </span>
      {shown.old && (
        <span key={shown.old.key} aria-hidden className="is-leaving truncate">
          {shown.old.text}
        </span>
      )}
    </span>
  )
}
