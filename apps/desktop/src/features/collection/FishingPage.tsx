// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { CardHeader } from "@/components/CardHeader"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GameIcon } from "@/components/GameIcon"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import {
  FISHING_REGIONS,
  type FishingRow,
  type FishingStatus,
  type FishingView,
  fishingView,
  listedFishing,
} from "@/domain/fishing"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useFishingListStore } from "@/stores/fishingListStore"
import { MaterialList } from "./FurnishingDetail"
import { AccountNotices, BackLink, HeadStat, PageHead } from "./parts"

const t = text.fishingPage
const FILTERS = ["all", "todo", "ready"] as const
const REGIONS = [...FISHING_REGIONS, { id: undefined, name: t.everyRegion }]
const STATUS_TONES: Record<FishingStatus, string> = {
  done: "text-(--ok)",
  ready: "text-(--accent-text)",
  short: "text-muted",
  notRead: "text-muted",
}

/**
 * What each region's Fishing Association gives for fish: what was exchanged, what there are
 * enough fish for, and the fish all the rest still takes.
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
      {view && (
        <Panel>
          <CardHeader title={t.fish}>
            <span className="text-[12px] text-muted">{t.fishNote}</span>
          </CardHeader>
          <MaterialList materials={view.fish} empty={t.noFish} />
        </Panel>
      )}
      {view && <List view={view} />}
    </div>
  )
}

/** The toolbar and, under it, a card for each region with the goods the filters leave. */
function List({ view }: { view: FishingView }) {
  const filter = useFishingListStore(s => s.filter)
  const query = useFishingListStore(s => s.query)
  const { setFilter, setQuery, reset } = useFishingListStore.getState()
  const rows = useMemo(() => listedFishing(view, filter, query), [view, filter, query])
  const allDone = filter === "todo" && query.trim() === "" && view.done === view.rows.length
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset aria-label={t.filterLabel} className="flex flex-wrap gap-1.5">
          {FILTERS.map(value => (
            <FilterChip key={value} pressed={filter === value} onPress={() => setFilter(value)}>
              {t.filters[value]}
            </FilterChip>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={query} label={t.search} onChange={setQuery} />
          <ShownCount shown={rows.length} total={view.rows.length} format={t.shown} />
        </div>
      </div>
      {rows.length === 0 &&
        (allDone ? (
          <EmptyState>{t.allDone}</EmptyState>
        ) : (
          <EmptyState action={<ClearFilters onPress={reset} />}>{t.noMatch}</EmptyState>
        ))}
      {REGIONS.map(({ id, name }) => {
        const of = rows.filter(row => row.good.city === id)
        if (of.length === 0) return null
        const all = view.rows.filter(row => row.good.city === id)
        return (
          <Panel key={name} aria-label={name} className="gap-0 py-3">
            <CardHeader title={name}>
              <span className="text-[12px] text-muted tabular">
                {t.progress(all.filter(row => row.status === "done").length, all.length)}
              </span>
            </CardHeader>
            <ul className="text-[13px]">
              {of.map(row => (
                <Good key={row.good.key} row={row} />
              ))}
            </ul>
          </Panel>
        )
      })}
    </>
  )
}

function Good({ row }: { row: FishingRow }) {
  const { good, status, had } = row
  return (
    <li
      className={cn(
        "grid grid-cols-[32%_minmax(0,1fr)_96px] items-center gap-3 border-border border-t py-2",
        status === "done" && "text-muted",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <GameIcon
          icon={row.icon}
          label={row.name}
          className={cn("size-9 rounded-[7px]", iconTone(row.rarity))}
        />
        <span className="flex min-w-0 flex-col">
          <span>{row.name}</span>
          <span className="text-[12px] text-muted">{row.type ?? t.weapon}</span>
        </span>
      </div>
      <ul aria-label={t.cost} className="flex flex-wrap gap-x-4 gap-y-1.5">
        {row.fish.map(fish => (
          <Fish key={fish.key} fish={fish} done={status === "done"} />
        ))}
      </ul>
      <span className="flex flex-col text-right">
        <span className={STATUS_TONES[status]}>{t.status[status]}</span>
        {good.limit > 1 && had !== undefined && (
          <span className="text-[12px] text-muted tabular">
            {status === "done"
              ? `${formatNumber(had)} / ${formatNumber(good.limit)}`
              : t.progress(had, good.limit)}
          </span>
        )}
      </span>
    </li>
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
