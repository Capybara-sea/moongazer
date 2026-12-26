// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown, Header, Popover } from "@heroui/react"
import { ArrowUp, ArrowUpDown, Funnel } from "lucide-react"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { togglePick } from "@/lib/picks"
import { nextSort, type Sort } from "@/lib/sortRows"
import { TickMark } from "./CheckboxField"
import { MenuHighlight } from "./MenuHighlight"
import { SearchBox } from "./SearchBox"

/** The header cells' look, the same in every list. */
export const HEADER_CELL =
  "whitespace-nowrap px-3 py-1.5 text-left font-normal text-[12px] text-muted"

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

/** A text search in the column's filter menu, above its ticks. */
type SearchBy = {
  value: string
  /** The box's placeholder and name. */
  label: string
  onChange: (value: string) => void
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
  searchBy?: SearchBy
  /** The rows shown and all rows, after the label: the list's count, on its first column. */
  count?: { shown: number; total: number }
}

/**
 * A list's column header: pressing it sorts by the column, its way, the other way, then back to
 * the list's own order; a funnel beside it ticks what the column keeps, or searches it.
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
  searchBy,
  count,
}: Props<K, V, W>) {
  const filters: FilterBy<string | number>[] = [filterBy, alsoFilterBy].filter(f => f !== undefined)
  const sorted = sortBy?.sort?.key === sortBy?.key ? sortBy?.sort : null
  const Cell = asDiv ? "div" : "th"
  const title = count
    ? text.filters.counted(
        label,
        count.shown === count.total
          ? formatNumber(count.total)
          : `${formatNumber(count.shown)} / ${formatNumber(count.total)}`,
      )
    : label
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
              "inline-flex cursor-pointer items-center gap-1 rounded-[6px] transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) motion-reduce:transition-none",
              sorted && "text-foreground",
            )}
          >
            {title}
            <span aria-hidden className="mg-swap size-3">
              <ArrowUpDown className={cn("size-full opacity-50", !sorted && "is-shown")} />
              <span className={cn("flex size-full", sorted && "is-shown")}>
                <ArrowUp className={cn("mg-chev size-full", sorted?.desc && "rotate-180")} />
              </span>
            </span>
          </button>
        ) : (
          title
        )}
        {(filters.length > 0 || searchBy) && (
          <ColumnFilter label={label} filters={filters} search={searchBy} />
        )}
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
  search,
}: {
  label: string
  filters: readonly FilterBy<string | number>[]
  search: SearchBy | undefined
}) {
  const picked = filters.reduce((sum, f) => sum + f.picks.length, 0)
  const searched = (search?.value.trim() ?? "") !== ""
  const active = picked > 0 || searched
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
  const trigger = (
    <Button
      variant="ghost"
      isIconOnly
      aria-label={
        picked > 0
          ? text.filters.picked(label, picked)
          : searched
            ? text.filters.searched(label)
            : text.filters.column(label)
      }
      className={cn(
        "btn-s -my-1.5 min-w-0 flex-none hover:text-foreground",
        active ? "text-(--accent)" : "text-muted",
      )}
    >
      {/* Sized by class: the button sets its icons to 16 px. */}
      <Funnel aria-hidden className="size-3" fill={active ? "currentColor" : "none"} />
    </Button>
  )
  const box = search && (
    <SearchBox
      value={search.value}
      label={search.label}
      onChange={search.onChange}
      autoFocus
      className="w-full"
    />
  )
  if (filters.length === 0)
    return (
      <Popover>
        {trigger}
        <Popover.Content placement="bottom start" offset={6} className="pop w-[220px]">
          <Popover.Dialog aria-label={text.filters.column(label)} className="p-1 outline-none">
            {box}
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
    )
  return (
    <Dropdown>
      {trigger}
      <Dropdown.Popover
        placement="bottom start"
        offset={6}
        className={cn("pop pop--menu", box ? "w-[220px]" : "min-w-[9rem]")}
      >
        <MenuHighlight />
        {box && <div className="p-1 pb-0">{box}</div>}
        <Dropdown.Menu
          aria-label={text.filters.column(label)}
          // The search box takes the focus instead of the first tick.
          autoFocus={box ? false : undefined}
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
                <Header className="px-2 pt-2 pb-1 font-normal text-[12px] text-muted">
                  {filter.title}
                </Header>
              )}
              {[{ value: undefined, label: filter.all }, ...filter.options].map(option => (
                <Dropdown.Item
                  key={itemKey(at, option.value)}
                  id={itemKey(at, option.value)}
                  textValue={option.label}
                  onAction={() => press(filter, option.value)}
                  className="gap-2 rounded-[6px] text-[13px]"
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
