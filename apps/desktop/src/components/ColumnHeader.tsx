// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown } from "@heroui/react"
import { ArrowUp, ArrowUpDown, Funnel } from "lucide-react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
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

type FilterBy = {
  value: string
  /** The first is "all", which filters nothing. */
  options: readonly { value: string; label: string }[]
  onPick: (value: string) => void
}

type Props<K extends string> = {
  label: string
  /** A cell of a grid of divs, not of a table. */
  asDiv?: boolean
  end?: boolean
  className?: string
  sortBy?: SortBy<K>
  filterBy?: FilterBy
}

/**
 * A list's column header: pressing it sorts by the column, its way, the other way, then back to
 * the list's own order; a funnel beside it picks what the column keeps.
 */
export function ColumnHeader<K extends string>({
  label,
  asDiv = false,
  end = false,
  className,
  sortBy,
  filterBy,
}: Props<K>) {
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

function ColumnFilter({ label, filterBy }: { label: string; filterBy: FilterBy }) {
  const active = filterBy.value !== filterBy.options[0]?.value
  const name = text.filters.column(label)
  return (
    <Dropdown>
      <Button
        variant="ghost"
        isIconOnly
        aria-label={name}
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
          aria-label={name}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={new Set([filterBy.value])}
          onAction={key => filterBy.onPick(String(key))}
        >
          {filterBy.options.map(option => (
            <Dropdown.Item
              key={option.value}
              id={option.value}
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
