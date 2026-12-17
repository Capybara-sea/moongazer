// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { CardHeader } from "@/components/CardHeader"
import { ColumnHeader } from "@/components/ColumnHeader"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import {
  FISHING_REGIONS,
  type FishingFilter,
  type FishingRegion,
  type FishingRow,
  type FishingStatus,
  type FishingView,
  fishingView,
  listedFishing,
  regionOf,
} from "@/domain/fishing"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { useCurrentAccount } from "@/stores/accountStore"
import { type FishingSortKey, useFishingListStore } from "@/stores/fishingListStore"
import { MaterialList } from "./FurnishingDetail"
import { AccountNotices, BackLink, ChipCount, HeadStat, PageHead } from "./parts"

const t = text.fishingPage
const FILTERS: FishingFilter[] = ["all", "todo", "ready", "done"]
const REGIONS: { id: FishingRegion; name: string }[] = [
  ...FISHING_REGIONS,
  { id: "any", name: t.anyRegion },
]
const STATUS_ORDER: FishingStatus[] = ["ready", "short", "done", "notRead"]
const STATUS_TONES: Record<FishingStatus, string> = {
  done: "text-(--ok)",
  ready: "text-(--accent-text)",
  short: "text-muted",
  notRead: "text-muted",
}
const SORT_VALUES: SortValues<FishingRow, FishingSortKey> = {
  name: r => r.name,
  type: typeText,
  region: r => REGIONS.findIndex(({ id }) => id === regionOf(r.good)),
  status: r => STATUS_ORDER.indexOf(r.status),
}

function typeText({ type }: FishingRow) {
  return type ?? t.weapon
}

/**
 * What each region's Fishing Association gives for fish: what was exchanged, what there are
 * enough fish for, and the fish still lacking for the rest.
 */
export function FishingPage() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? fishingView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead title={t.title}>
        {view && (
          <>
            <HeadStat
              label={t.done}
              value={view.done}
              of={view.rows.length}
              bar={view.done / view.rows.length}
            />
            <HeadStat label={t.ready} value={view.ready} unit={t.items} tip={t.readyLine} />
          </>
        )}
      </PageHead>
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && view.notRead > 0 && <Notice title={t.someNotRead(view.notRead)} />}
      {view && view.fish.length > 0 && (
        <Panel>
          <CardHeader title={t.fish}>
            <span className="text-[12px] text-muted">{t.fishNote}</span>
          </CardHeader>
          <MaterialList materials={view.fish} />
        </Panel>
      )}
      {view && <Toolbar view={view} />}
      {view && <Table view={view} />}
    </div>
  )
}

/** The rows the toolbar and the status column's filter leave. */
function useListed(view: FishingView) {
  const region = useFishingListStore(s => s.region)
  const filter = useFishingListStore(s => s.filter)
  const query = useFishingListStore(s => s.query)
  return listedFishing(view, region, filter, query)
}

function Toolbar({ view }: { view: FishingView }) {
  const region = useFishingListStore(s => s.region)
  const query = useFishingListStore(s => s.query)
  const { setRegion, setQuery } = useFishingListStore.getState()
  const shown = useListed(view).length
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.regions} className="flex flex-wrap gap-1.5">
        <FilterChip pressed={region === null} onPress={() => setRegion(null)}>
          {t.allRegions}
        </FilterChip>
        {REGIONS.map(({ id, name }) => {
          const rows = view.rows.filter(r => regionOf(r.good) === id)
          return (
            <FilterChip key={id} pressed={region === id} onPress={() => setRegion(id)}>
              {name}
              <ChipCount
                done={rows.filter(r => r.status === "done").length}
                total={rows.length}
                pressed={region === id}
              />
            </FilterChip>
          )
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <ShownCount shown={shown} total={view.rows.length} format={t.shown} />
      </div>
    </div>
  )
}

function Table({ view }: { view: FishingView }) {
  const region = useFishingListStore(s => s.region)
  const filter = useFishingListStore(s => s.filter)
  const query = useFishingListStore(s => s.query)
  const sort = useFishingListStore(s => s.sort)
  const { setFilter, setSort, reset } = useFishingListStore.getState()
  const rows = sortRows(useListed(view), sort, SORT_VALUES)
  const allDone =
    filter === "todo" && region === null && query.trim() === "" && view.done === view.rows.length
  const sortBy = (key: FishingSortKey) => ({ key, sort, onSort: setSort })
  return (
    <Panel className="p-2">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <ColumnHeader label={t.columns.item} sortBy={sortBy("name")} />
            <ColumnHeader label={t.columns.type} sortBy={sortBy("type")} />
            <ColumnHeader label={t.columns.region} sortBy={sortBy("region")} />
            <ColumnHeader label={t.columns.cost} />
            <ColumnHeader
              label={t.columns.status}
              end
              sortBy={sortBy("status")}
              filterBy={{
                value: filter,
                options: FILTERS.map(value => ({ value, label: t.filters[value] })),
                onPick: value => setFilter(FILTERS.find(f => f === value) ?? "all"),
              }}
            />
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <Good key={row.good.key} row={row} />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <EmptyLine
          action={allDone ? undefined : <ClearFilters onPress={reset} />}
          className="border-border border-t px-2.5"
        >
          {allDone ? t.allDone : t.noMatch}
        </EmptyLine>
      )}
    </Panel>
  )
}

function Good({ row }: { row: FishingRow }) {
  const { good, status, had } = row
  const done = status === "done"
  return (
    <tr className={cn("border-border border-t", done && "text-muted")}>
      <td className="px-2.5 py-1.5">
        <span className="flex min-w-[150px] items-center gap-2.5">
          <GameIcon
            icon={row.icon}
            label={row.name}
            className={cn("size-8 flex-none rounded-[7px] text-[13px]", iconTone(row.rarity))}
          />
          <span className="font-medium">{row.name}</span>
        </span>
      </td>
      <td className="break-keep px-2.5 py-1.5">{typeText(row)}</td>
      <td className="whitespace-nowrap px-2.5 py-1.5">
        {REGIONS.find(({ id }) => id === regionOf(good))?.name}
      </td>
      <td className="px-2.5 py-1.5">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
          {row.fish.map(fish => (
            <Fish key={fish.key} fish={fish} done={done} />
          ))}
        </ul>
      </td>
      <td className="whitespace-nowrap px-2.5 py-1.5 text-right">
        <span className="flex flex-col">
          <span className={STATUS_TONES[status]}>{t.status[status]}</span>
          {good.limit > 1 && had !== undefined && (
            <span className="text-[12px] text-muted tabular">
              {done
                ? `${formatNumber(had)} / ${formatNumber(good.limit)}`
                : t.progress(had, good.limit)}
            </span>
          )}
        </span>
      </td>
    </tr>
  )
}

/** A fish with the bag's count against what one exchange takes; only the latter once done. */
function Fish({ fish, done }: { fish: FishingRow["fish"][number]; done: boolean }) {
  const { icon, name, need, have } = fish
  return (
    <li className="flex items-center gap-1.5 tabular">
      <GameIcon icon={icon} label={name} className={cn("size-7 rounded-[6px]", iconTone(1))} />
      {done || have === undefined ? (
        <span>×{formatNumber(need)}</span>
      ) : (
        <span>
          <span className={cn(have < need && "text-(--err)")}>{formatNumber(have)}</span>
          <span className="text-muted"> / {formatNumber(need)}</span>
        </span>
      )}
    </li>
  )
}
