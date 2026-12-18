// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown, Header } from "@heroui/react"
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
  /** Its heading, shown when the column has two filters. */
  title?: string
  /** The options ticked, any of which a row may fit; empty for all. */
  picks: readonly V[]
  /** The first line's label, which clears the ticks. */
  all: string
  options: readonly { value: V; label: string }[]
  // A method, so that filters of numbers and of strings fit in one list.
  onPick(picks: V[]): void
}

type Props<K extends string, V extends string | number, W extends string | number> = {
  label: string
  /** A cell of a grid of divs, not of a table. */
  asDiv?: boolean
  end?: boolean
  className?: string
  sortBy?: SortBy<K>
  filterBy?: FilterBy<V>
  /** A second filter, under the first in the same menu. */
  alsoFilterBy?: FilterBy<W>
}

/**
 * A list's column header: pressing it sorts by the column, its way, the other way, then back to
 * the list's own order; a funnel beside it ticks what the column keeps.
 */
export function ColumnHeader<
  K extends string,
  V extends string | number = never,
  W extends string | number = never,
>({
  label,
  asDiv = false,
  end = false,
  className,
  sortBy,
  filterBy,
  alsoFilterBy,
}: Props<K, V, W>) {
  const filters: FilterBy<string | number>[] = [filterBy, alsoFilterBy].filter(f => f !== undefined)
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
        {filters.length > 0 && <ColumnFilter label={label} filters={filters} />}
      </span>
    </Cell>
  )
}

/** A menu item's key: the filter's place in the menu, then the option's value, or none for all. */
function itemKey(at: number, value?: string | number) {
  return value === undefined ? String(at) : `${at}:${value}`
}

function ColumnFilter({
  label,
  filters,
}: {
  label: string
  filters: readonly FilterBy<string | number>[]
}) {
  const picked = filters.reduce((sum, f) => sum + f.picks.length, 0)
  const active = picked > 0
  const press = ({ picks, options, onPick }: FilterBy<string | number>, value?: string | number) =>
    onPick(
      value === undefined
        ? []
        : togglePick(
            options.map(o => o.value),
            picks,
            value,
          ),
    )
  return (
    <Dropdown>
      <Button
        variant="ghost"
        isIconOnly
        aria-label={active ? text.filters.picked(label, picked) : text.filters.column(label)}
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
          // Enter would close it, unlike a click and Space.
          shouldCloseOnSelect={false}
        >
          {filters.map((filter, at) => (
            <Dropdown.Section
              key={filter.all}
              id={`filter-${at}`}
              aria-label={filter.title ?? label}
              selectionMode="multiple"
              disallowEmptySelection
              selectedKeys={
                filter.picks.length > 0 ? filter.picks.map(v => itemKey(at, v)) : [itemKey(at)]
              }
            >
              {filters.length > 1 && (
                <Header className="px-2 pt-2 pb-1 font-medium text-[12px] text-muted">
                  {filter.title}
                </Header>
              )}
              {[{ value: undefined, label: filter.all }, ...filter.options].map(option => (
                <Dropdown.Item
                  key={itemKey(at, option.value)}
                  id={itemKey(at, option.value)}
                  textValue={option.label}
                  onAction={() => press(filter, option.value)}
                  className="gap-2.5 rounded-[6px] text-[13px]"
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <Dropdown.ItemIndicator>
                    <TickMark className="size-4 [stroke-width:2]" />
                  </Dropdown.ItemIndicator>
                </Dropdown.Item>
              ))}
            </Dropdown.Section>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}
