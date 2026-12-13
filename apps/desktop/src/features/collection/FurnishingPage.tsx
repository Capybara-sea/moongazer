// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { Bar } from "@/components/Bar"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { Panel } from "@/components/Panel"
import { RollingNumber } from "@/components/RollingNumber"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
import { TabFrame } from "@/components/TabFrame"
import {
  COMPANION_PRIMOGEMS,
  COMPANION_TOTAL,
  FURNISHING_SETS,
  type FurnishingView,
  furnishingView,
} from "@/domain/furnishing"
import { text } from "@/i18n"
import { formatDateTime, formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useRealmListStore } from "@/stores/realmListStore"
import { NeedList } from "./FurnishingNeed"
import { CharacterList, SetList } from "./FurnishingSets"
import { listedCount, viewTotals } from "./furnishingLists"
import { AccountNotices, BackLink } from "./parts"

const t = text.furnishingPage
const OUTDOOR = FURNISHING_SETS.filter(s => s.outdoor).length
const VIEWS = ["sets", "characters", "furnishings"] as const
const FILTERS = ["all", "notLearned", "claimable"] as const
const ID_BASE = "furnishing-view"

/**
 * The gift sets: how many are learned and whole in the bag, and those the companions still give
 * primogems for, with what the bag lacks of each and how it is come by. The filter picks the sets;
 * the views show those by set, by character or as the furnishings they need.
 */
export function FurnishingPage() {
  const { snapshot, account } = useCurrentAccount()
  const read = account?.collections?.furnishingSets !== undefined
  const view = useMemo(
    () => (account && read ? furnishingView(account) : undefined),
    [account, read],
  )
  const shown = useRealmListStore(s => s.view)
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <div className="flex flex-col gap-0.5">
        <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
        {snapshot && (
          <span className="text-[12px] text-muted tabular">
            {[
              t.summary(FURNISHING_SETS.length, FURNISHING_SETS.length - OUTDOOR, OUTDOOR),
              text.characters.snapshotAt(formatDateTime(snapshot.takenAt)),
            ].join(" · ")}
          </span>
        )}
      </div>
      <AccountNotices />
      {account && !read && <EmptyState>{t.notRead}</EmptyState>}
      {view && !view.bag && <Notice title={t.noBag} />}
      {view && <Stats view={view} />}
      {view && account && <Toolbar view={view} materials={account.materials} />}
      {view && (
        <TabFrame
          value={shown}
          order={VIEWS}
          idBase={ID_BASE}
          panelClassName="flex flex-col gap-4"
          render={of =>
            of === "sets" ? (
              <SetList view={view} />
            ) : of === "characters" ? (
              <CharacterList view={view} />
            ) : (
              account && <NeedList view={view} materials={account.materials} />
            )
          }
        />
      )}
    </div>
  )
}

type ToolbarProps = { view: FurnishingView; materials: Map<string, number> }

function Toolbar({ view, materials }: ToolbarProps) {
  const shown = useRealmListStore(s => s.view)
  const sets = useRealmListStore(s => s.sets)
  const query = useRealmListStore(s => s.query)
  const onlyShort = useRealmListStore(s => s.onlyShort)
  const place = useRealmListStore(s => s.place)
  const getting = useRealmListStore(s => s.getting)
  const { setView, setSets, setQuery } = useRealmListStore.getState()
  const count = useMemo(
    () => listedCount(view, materials, shown, { sets, onlyShort, query, place, getting }),
    [view, materials, shown, sets, onlyShort, query, place, getting],
  )
  const totals = useMemo(() => viewTotals(view, materials), [view, materials])
  const options = VIEWS.map(value => ({ value, label: t.views[value] }))
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.setFilterLabel} className="flex flex-wrap gap-1.5">
        {FILTERS.map(value => (
          <FilterChip key={value} pressed={sets === value} onPress={() => setSets(value)}>
            {t.setFilters[value]}
          </FilterChip>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          mode="tab"
          idBase={ID_BASE}
          label={t.viewLabel}
          value={shown}
          options={options}
          onPick={setView}
        />
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <ShownCount
          shown={count}
          total={totals[shown]}
          widest={Math.max(...Object.values(totals))}
          format={t.shown}
        />
      </div>
    </div>
  )
}

function Stats({ view }: { view: FurnishingView }) {
  const total = FURNISHING_SETS.length
  return (
    <Panel
      aria-label={t.stats}
      className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4 p-4"
    >
      <Stat label={t.learned} value={view.learned} of={total} line={t.learnedLine} />
      <Stat
        label={t.whole}
        value={view.whole}
        of={total}
        line={view.craftable === undefined ? t.wholeMissing : t.wholeLine(view.craftable)}
        note={view.bag ? t.placedNote : undefined}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] text-muted">{t.primogems}</span>
        <span className="font-semibold text-[20px] text-(--gold-fg) tabular">
          <RollingNumber value={view.claimable * COMPANION_PRIMOGEMS} />
        </span>
        <Bar
          value={COMPANION_TOTAL > 0 ? view.claimed / COMPANION_TOTAL : 0}
          tone="gold"
          className="h-1.5"
        />
        <span className="text-[12px] text-muted tabular">
          {t.primogemsLine(view.claimed, COMPANION_TOTAL)}
        </span>
      </div>
    </Panel>
  )
}

type StatProps = {
  label: string
  value: number | undefined
  of: number
  line: string
  note?: string
}

function Stat({ label, value, of, line, note }: StatProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="font-semibold text-[20px] tabular">
        {value === undefined ? text.number.missing : <RollingNumber value={value} />}{" "}
        <span className="font-normal text-[14px] text-muted">/ {formatNumber(of)}</span>
      </span>
      <Bar value={value !== undefined && of > 0 ? value / of : 0} className="h-1.5" />
      <span className="text-[12px] text-muted tabular">{line}</span>
      {note && <span className="text-[12px] text-muted">{note}</span>}
    </div>
  )
}
