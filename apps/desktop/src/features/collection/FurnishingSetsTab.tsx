// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
import { StatTile } from "@/components/StatTile"
import { TabFrame } from "@/components/TabFrame"
import {
  COMPANION_PRIMOGEMS,
  COMPANION_TOTAL,
  FURNISHING_SETS,
  type FurnishingView,
} from "@/domain/furnishing"
import { text } from "@/i18n"
import { useCurrentAccount } from "@/stores/accountStore"
import { useRealmListStore } from "@/stores/realmListStore"
import { NeedList } from "./FurnishingNeed"
import { CharacterList, SetList } from "./FurnishingSets"
import { listedCount, viewTotals } from "./furnishingLists"

const t = text.furnishingPage
const VIEWS = ["sets", "characters", "furnishings"] as const
const FILTERS = ["all", "notLearned", "claimable"] as const
const ID_BASE = "furnishing-view"

/**
 * The gift sets: how many are learned and whole in the bag, and those the companions still give
 * primogems for, with what the bag lacks of each and how it is come by. The filter picks the sets;
 * the views show those by set, by character or as the furnishings they need. `view` is missing
 * when the snapshot has no sets.
 */
export function FurnishingSetsTab({ view }: { view: FurnishingView | undefined }) {
  const { account } = useCurrentAccount()
  const shown = useRealmListStore(s => s.view)
  return (
    <>
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && (
        <div className="flex flex-wrap gap-2">
          <SetStats view={view} />
        </div>
      )}
      {view && !view.bag && <Notice title={t.noBag} />}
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
    </>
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
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <Segmented
          mode="tab"
          idBase={ID_BASE}
          label={t.viewLabel}
          value={shown}
          options={options}
          onPick={setView}
        />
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

/** The sets learned, those whole in the bag and the primogems left: the tab's main numbers. */
function SetStats({ view }: { view: FurnishingView }) {
  const total = FURNISHING_SETS.length
  return (
    <>
      <StatTile
        label={t.learned}
        value={view.learned}
        of={total}
        bar={total > 0 ? view.learned / total : 0}
        tip={t.learnedLine}
      />
      <StatTile
        label={t.whole}
        value={view.whole ?? text.snapshot.notRead}
        of={view.whole === undefined ? undefined : total}
        bar={view.whole === undefined || total === 0 ? undefined : view.whole / total}
        tip={[
          view.craftable === undefined ? t.wholeMissing : t.wholeLine(view.craftable),
          ...(view.bag ? [t.placedNote] : []),
        ].join("\n")}
      />
      <StatTile
        label={t.primogems}
        value={view.claimable * COMPANION_PRIMOGEMS}
        bar={COMPANION_TOTAL > 0 ? view.claimed / COMPANION_TOTAL : 0}
        gold
        tip={t.primogemsLine(view.claimed, COMPANION_TOTAL)}
      />
    </>
  )
}
