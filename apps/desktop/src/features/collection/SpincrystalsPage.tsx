// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { ColumnHeader } from "@/components/ColumnHeader"
import { ClearFilters, EmptyLine } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import {
  listedSpincrystals,
  SPINCRYSTAL_AREAS,
  SPINCRYSTALS,
  type SpincrystalRow,
  type SpincrystalView,
  spincrystalView,
} from "@/domain/spincrystals"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { useCurrentAccount } from "@/stores/accountStore"
import {
  type SpincrystalFilter,
  type SpincrystalSortKey,
  useRealmListStore,
} from "@/stores/realmListStore"
import { AccountNotices, BackLink, ChipCount, HeadStat, PageHead } from "./parts"

const t = text.spincrystalPage
const FILTERS: SpincrystalFilter[] = ["all", "placed", "bag", "none"]
const STATUS_ORDER = ["placed", "bag", "none"]
const SORT_VALUES: SortValues<SpincrystalRow, SpincrystalSortKey> = {
  label: r => r.info.id,
  song: r => r.info.song,
  hint: r => r.info.hint,
  status: r => STATUS_ORDER.indexOf(r.status),
}

/** The spincrystals by area: which are in the realm, which wait in the bag and where the rest are. */
export function SpincrystalsPage() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? spincrystalView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead title={t.title}>{view && <Stats view={view} />}</PageHead>
      <AccountNotices />
      {view && !view.realmRead && <Notice title={t.realmNote} />}
      {view && <Areas view={view} />}
      {view && <Table view={view} />}
    </div>
  )
}

function Stats({ view }: { view: SpincrystalView }) {
  const total = SPINCRYSTALS.length
  const had = view.placed + view.bag
  return (
    <>
      <HeadStat label={t.had} value={had} of={total} bar={total > 0 ? had / total : 0} />
      <HeadStat
        label={t.placed}
        value={view.realmRead ? formatNumber(view.placed) : t.notPlacedRead}
        tip={t.placedLine}
      />
      <HeadStat label={t.bag} value={view.bag} tip={t.bagLine} />
    </>
  )
}

function Areas({ view }: { view: SpincrystalView }) {
  const area = useRealmListStore(s => s.area)
  const filter = useRealmListStore(s => s.filter)
  const query = useRealmListStore(s => s.crystalQuery)
  const { setArea, setCrystalQuery } = useRealmListStore.getState()
  const chips = [{ id: null, name: t.allAreas }, ...SPINCRYSTAL_AREAS]
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.areas} className="flex flex-wrap gap-1.5">
        {chips.map(chip => {
          const rows = view.rows.filter(r => chip.id === null || r.info.area === chip.id)
          return (
            <FilterChip
              key={chip.id ?? "all"}
              pressed={area === chip.id}
              onPress={() => setArea(chip.id)}
            >
              {chip.name}
              {chip.id !== null && (
                <ChipCount
                  done={rows.filter(r => r.status !== "none").length}
                  total={rows.length}
                  pressed={area === chip.id}
                />
              )}
            </FilterChip>
          )
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} label={t.search} onChange={setCrystalQuery} />
        <ShownCount
          shown={listedSpincrystals(view, area, filter, query).length}
          total={view.rows.length}
          format={t.shown}
        />
      </div>
    </div>
  )
}

const STATUS_TONES: Record<string, string> = {
  placed: "text-(--ok)",
  bag: "text-(--warn)",
  none: "text-muted",
}

function Table({ view }: { view: SpincrystalView }) {
  const area = useRealmListStore(s => s.area)
  const filter = useRealmListStore(s => s.filter)
  const query = useRealmListStore(s => s.crystalQuery)
  const sort = useRealmListStore(s => s.crystalSort)
  const rows = sortRows(listedSpincrystals(view, area, filter, query), sort, SORT_VALUES)
  const sortBy = (key: SpincrystalSortKey) => ({
    key,
    sort,
    onSort: useRealmListStore.getState().setCrystalSort,
  })
  return (
    <Panel className="p-2">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <ColumnHeader label={t.columns.label} sortBy={sortBy("label")} />
            <ColumnHeader label={t.columns.song} sortBy={sortBy("song")} />
            <ColumnHeader label={t.columns.hint} sortBy={sortBy("hint")} />
            <ColumnHeader
              label={t.columns.status}
              end
              sortBy={sortBy("status")}
              filterBy={{
                value: filter,
                options: FILTERS.map(value => ({ value, label: t.filters[value] ?? value })),
                onPick: value =>
                  useRealmListStore.getState().setFilter(FILTERS.find(f => f === value) ?? "all"),
              }}
            />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ info, status }) => (
            <tr
              key={info.id}
              className={cn("border-border border-t", status === "placed" && "text-muted")}
            >
              <td className="px-2.5 py-1.5 tabular">{info.label}</td>
              <td className="px-2.5 py-1.5">{info.song ?? text.number.missing}</td>
              <td className="px-2.5 py-1.5 text-muted">{info.hint ?? text.number.missing}</td>
              <td className={cn("px-2.5 py-1.5 text-right", STATUS_TONES[status])}>
                {t.status[status]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <EmptyLine
          action={<ClearFilters onPress={useRealmListStore.getState().resetCrystals} />}
          className="border-border border-t px-2.5"
        >
          {t.noMatch}
        </EmptyLine>
      )}
    </Panel>
  )
}
