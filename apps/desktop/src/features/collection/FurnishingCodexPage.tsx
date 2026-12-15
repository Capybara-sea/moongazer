// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { Segmented } from "@/components/Segmented"
import { ShownCount } from "@/components/ShownCount"
import {
  BLUEPRINT_TOTAL,
  CODEX,
  CODEX_CATEGORIES,
  type CodexFilters,
  type CodexView,
  codexView,
  listedCodex,
} from "@/domain/furnishingCodex"
import { text } from "@/i18n"
import { useCurrentAccount } from "@/stores/accountStore"
import { useFurnishingCodexStore } from "@/stores/furnishingCodexStore"
import { CodexTable } from "./FurnishingCodexTable"
import { AccountNotices, BackLink, ChipCount, HeadStat, PageHead } from "./parts"

const t = text.furnishingCodexPage
const PLACES = ["all", "indoor", "outdoor"] as const

/**
 * Every furnishing there is: whether its blueprint is learned, how many the bag holds and where it
 * comes from. Those placed in the realm cannot be read, so none is ever said not to be owned.
 */
export function FurnishingCodexPage() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? codexView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead title={t.title} line={[t.placedNote]}>
        {view && <Stats view={view} />}
      </PageHead>
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && view.learned === undefined && <Notice title={t.noBlueprints} />}
      {view && view.held === undefined && <Notice title={t.noBag} />}
      {view && <List view={view} />}
    </div>
  )
}

function Stats({ view }: { view: CodexView }) {
  return (
    <>
      {view.learned === undefined ? (
        <HeadStat label={t.learned} value={text.snapshot.notRead} />
      ) : (
        <HeadStat
          label={t.learned}
          value={view.learned}
          of={BLUEPRINT_TOTAL}
          bar={view.learned / BLUEPRINT_TOTAL}
          tip={t.learnedLine}
        />
      )}
      <HeadStat
        label={t.held}
        value={view.held ?? text.snapshot.notRead}
        unit={view.held === undefined ? undefined : t.kinds}
        tip={t.heldLine}
      />
    </>
  )
}

/** The toolbar and the table under it, which show the same filtered rows. */
function List({ view }: { view: CodexView }) {
  const filters = useFurnishingCodexStore(
    useShallow(({ category, place, rarity, origin, blueprint, query }) => ({
      category,
      place,
      rarity,
      origin,
      blueprint,
      query,
    })),
  )
  const rows = useMemo(() => listedCodex(view, filters), [view, filters])
  return (
    <>
      <Toolbar view={view} filters={filters} shown={rows.length} />
      <CodexTable rows={rows} filters={filters} bag={view.held !== undefined} />
    </>
  )
}

type ToolbarProps = {
  view: CodexView
  filters: CodexFilters
  shown: number
}

function Toolbar({ view, filters, shown }: ToolbarProps) {
  const { category, place, query } = filters
  const { setFilters } = useFurnishingCodexStore.getState()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.categories} className="flex flex-wrap gap-1.5">
        <FilterChip pressed={category === null} onPress={() => setFilters({ category: null })}>
          {t.all}
        </FilterChip>
        {CODEX_CATEGORIES.map(({ name, blueprints }) => (
          <FilterChip
            key={name}
            pressed={category === name}
            onPress={() => setFilters({ category: name })}
          >
            {name}
            {blueprints > 0 && view.learned !== undefined && (
              <ChipCount
                done={view.learnedIn.get(name) ?? 0}
                total={blueprints}
                pressed={category === name}
              />
            )}
          </FilterChip>
        ))}
      </fieldset>
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <Segmented
          label={t.placeLabel}
          value={place}
          options={PLACES.map(value => ({ value, label: t.places[value] }))}
          onPick={place => setFilters({ place })}
        />
        <SearchBox value={query} label={t.search} onChange={query => setFilters({ query })} />
        <ShownCount shown={shown} total={CODEX.length} format={t.shown} />
      </div>
    </div>
  )
}
