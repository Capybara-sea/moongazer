// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CheckboxField } from "@/components/CheckboxField"
import { ClearFilters, EmptyLine } from "@/components/EmptyState"
import { Panel } from "@/components/Panel"
import { type FurnishingView, setsNeed } from "@/domain/furnishing"
import { text } from "@/i18n"
import { useRealmListStore } from "@/stores/realmListStore"
import { CoinCost, MaterialList, UnitTable } from "./FurnishingDetail"
import { keptSets, listedNeed, nothingKept } from "./furnishingLists"

const t = text.furnishingPage

type Props = {
  view: FurnishingView
  /** The bag's materials by key, to set the crafting cost against. */
  materials: Map<string, number>
}

/**
 * Every furnishing the filtered sets need, each at the most one set needs, with what the
 * bag lacks, and what making the lacking ones costs; only the lacking ones unless asked.
 */
export function NeedList({ view, materials }: Props) {
  const filter = useRealmListStore(s => s.sets)
  const onlyShort = useRealmListStore(s => s.onlyShort)
  const query = useRealmListStore(s => s.query)
    .trim()
    .toLowerCase()
  const getting = useRealmListStore(s => s.getting)
  const { setOnlyShort } = useRealmListStore.getState()
  const need = setsNeed(keptSets(view.rows, filter), view.bag, materials)
  const filtering = view.bag && onlyShort
  const cost = filtering ? need.materials.filter(m => m.need > m.have) : need.materials
  const items = listedNeed(need, filtering, query, getting)
  const empty =
    nothingKept(view, filter) ?? (filtering && need.lacking === 0 ? t.noneShort : t.noneFurnishings)
  return (
    <Panel className="gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {view.bag && (
          <CheckboxField checked={onlyShort} label={t.onlyShort} onChange={setOnlyShort} />
        )}
        <span className="text-[12px] text-muted">{t.needNote(filter)}</span>
      </div>
      {need.items.length > 0 && (
        <MaterialList
          title={t.materials}
          materials={cost}
          empty={need.materials.length > 0 ? t.materialsEnough : t.noMaterials}
        />
      )}
      {need.items.length > 0 && <CoinCost title={t.coins} cost={need.coins} have={view.coins} />}
      <UnitTable caption={t.views.furnishings} units={items} bag={view.bag} usedBy sortable />
      {items.length === 0 && (
        <EmptyLine
          action={
            empty === t.noneFurnishings ? (
              <ClearFilters onPress={useRealmListStore.getState().resetSets} />
            ) : undefined
          }
          className="-mt-3 border-border border-t px-0 py-2"
        >
          {empty}
        </EmptyLine>
      )}
    </Panel>
  )
}
