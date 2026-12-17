// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown } from "@heroui/react"
import { ArrowUp, ArrowUpDown, Funnel } from "lucide-react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { togglePick } from "@/lib/picks"
import { nextSort, type Sort } from "@/lib/sortRows"
import { TickMark } from "./CheckboxField"
import { MenuHighlight } from "./MenuHighlight"

/** The header cells' look, the same in every list. */
export const HEADER_CELL =
  "whitespace-nowrap px-2.5 py-1.5 text-left font-normal text-[12px] text-muted"

type SortBy<K extends string> = {
  key: K
  sort: Sort<K>
  onSort: (sort: Sort<K>) => void
  /** Pressed first, it sorts down: for counts, where the most matter. */
  firstDesc?: boolean
}

type FilterBy<V extends string | number> = {
  /** The options ticked, any of which a row may fit; empty for all. */
  picks: readonly V[]
  /** The first line's label, which clears the ticks. */
  all: string
  options: readonly { value: V; label: string }[]
  onPick: (picks: V[]) => void
}

type Props<K extends string, V extends string | number> = {
  label: string
  /** A cell of a grid of divs, not of a table. */
  asDiv?: boolean
  end?: boolean
  className?: string
  sortBy?: SortBy<K>
  filterBy?: FilterBy<V>
}

/**
 * A list's column header: pressing it sorts by the column, its way, the other way, then back to
 * the list's own order; a funnel beside it ticks what the column keeps.
 */
export function ColumnHeader<K extends string, V extends string | number = never>({
  label,
  asDiv = false,
  end = false,
  className,
  sortBy,
  filterBy,
}: Props<K, V>) {
  const sorted = sortBy?.sort?.key === sortBy?.key ? sortBy?.sort : null
  const Cell = asDiv ? "div" : "th"
  return (
    <Cell
      scope={asDiv ? undefined : "col"}
      aria-sort={asDiv || !sorted ? undefined : sorted.desc ? "descending" : "ascending"}
      className={cn(HEADER_CELL, end && "text-right", className)}
    >
      <span className={cn("inline-flex items-center gap-0.5 align-middle", end && "justify-end")}>
        {sortBy ? (
          <button
            type="button"
            onClick={() =>
              sortBy.onSort(nextSort(sortBy.sort, sortBy.key, sortBy.firstDesc ?? false))
            }
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-[4px] transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
              sorted && "text-foreground",
            )}
          >
            {label}
            <span aria-hidden className="mg-swap size-3">
              <ArrowUpDown className={cn("size-full opacity-50", !sorted && "is-shown")} />
              <span className={cn("flex size-full", sorted && "is-shown")}>
                <ArrowUp className={cn("mg-chev size-full", sorted?.desc && "rotate-180")} />
              </span>
            </span>
          </button>
        ) : (
          label
        )}
        {filterBy && <ColumnFilter label={label} filterBy={filterBy} />}
      </span>
    </Cell>
  )
}

const ALL = "all"

function ColumnFilter<V extends string | number>({
  label,
  filterBy: { picks, all, options, onPick },
}: {
  label: string
  filterBy: FilterBy<V>
}) {
  const active = picks.length > 0
  const press = (key: string) => {
    const option = options.find(o => String(o.value) === key)
    onPick(
      option
        ? togglePick(
            options.map(o => o.value),
            picks,
            option.value,
          )
        : [],
    )
  }
  return (
    <Dropdown>
      <Button
        variant="ghost"
        isIconOnly
        aria-label={active ? text.filters.picked(label, picks.length) : text.filters.column(label)}
        className={cn(
          "btn-xs -my-1 min-w-0 flex-none hover:text-foreground",
          active ? "text-(--accent)" : "text-muted",
        )}
      >
        {/* Sized by class: the button sets its icons to 16 px. */}
        <Funnel aria-hidden className="size-3" fill={active ? "currentColor" : "none"} />
      </Button>
      <Dropdown.Popover placement="bottom start" offset={6} className="pop pop--menu min-w-[9rem]">
        <MenuHighlight />
        <Dropdown.Menu
          aria-label={text.filters.column(label)}
          selectionMode="multiple"
          // Enter would close it, unlike a click and Space.
          shouldCloseOnSelect={false}
          disallowEmptySelection
          selectedKeys={active ? picks.map(String) : [ALL]}
          onAction={key => press(String(key))}
        >
          {[{ value: ALL, label: all }, ...options].map(option => (
            <Dropdown.Item
              key={option.value}
              id={String(option.value)}
              textValue={option.label}
              className="gap-2.5 rounded-[6px] text-[13px]"
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              <Dropdown.ItemIndicator>
                <TickMark className="size-4 [stroke-width:2]" />
              </Dropdown.ItemIndicator>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}
