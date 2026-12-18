// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { Bar } from "@/components/Bar"
import { EmptyState } from "@/components/EmptyState"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import {
  BLUEPRINT_TOTAL,
  CODEX,
  CODEX_CATEGORIES,
  type CodexView,
  codexView,
  listedCodex,
} from "@/domain/furnishingCodex"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useFurnishingCodexStore } from "@/stores/furnishingCodexStore"
import { CodexTable } from "./FurnishingCodexTable"
import { HeadStat } from "./parts"

const t = text.furnishingCodexPage

/**
 * Every furnishing there is: whether its blueprint is learned, how many the bag holds and where it
 * comes from. Those placed in the realm cannot be read, so none is ever said not to be owned.
 */
export function FurnishingCodexTab() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? codexView(account) : undefined), [account])
  return (
    <>
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && view.learned === undefined && <Notice title={t.noBlueprints} />}
      {view && view.held === undefined && <Notice title={t.noBag} />}
      {view && <Stats view={view} />}
      {view && <List view={view} />}
    </>
  )
}

function Stats({ view }: { view: CodexView }) {
  return (
    <div className="flex flex-wrap items-stretch gap-2.5">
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
    </div>
  )
}

/** The search over the categories on the left and the table on the right, as the anecdotes are. */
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
  const { setFilters } = useFurnishingCodexStore.getState()
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox
          value={filters.query}
          label={t.search}
          onChange={query => setFilters({ query })}
        />
        <ShownCount shown={rows.length} total={CODEX.length} format={t.shown} />
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <Categories view={view} category={filters.category} />
        <div className="@container flex min-w-0 flex-[999_1_520px] flex-col">
          <CodexTable rows={rows} filters={filters} bag={view.held !== undefined} />
        </div>
      </div>
    </>
  )
}

/** Every category with its learned blueprints; animals have none, so they show no count. */
function Categories({ view, category }: { view: CodexView; category: string | null }) {
  const { setFilters } = useFurnishingCodexStore.getState()
  return (
    <aside
      aria-label={t.categories}
      className="glass flex max-w-[288px] flex-[1_1_260px] flex-col gap-2 rounded-[14px] border border-border bg-surface p-2.5"
    >
      <button
        type="button"
        aria-pressed={category === null}
        onClick={() => setFilters({ category: null })}
        className={cn(
          "h-9 cursor-pointer rounded-[8px] font-semibold text-[13px] transition-colors duration-150 motion-reduce:transition-none",
          category === null ? "bg-(--accent-soft)" : "hover:bg-default/60",
        )}
      >
        {t.allCategories(view.learned, BLUEPRINT_TOTAL)}
      </button>
      <div className="flex flex-col gap-1">
        {CODEX_CATEGORIES.map(({ name, blueprints }) => {
          const on = category === name
          const done = view.learned === undefined ? undefined : (view.learnedIn.get(name) ?? 0)
          const counted = done !== undefined && blueprints > 0
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => setFilters({ category: on ? null : name })}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-[10px] border px-2.5 py-2 text-left transition-colors duration-150 motion-reduce:transition-none",
                on ? "border-accent bg-(--accent-soft)" : "border-transparent hover:bg-default/60",
              )}
            >
              <span className="flex w-full items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
                <span className="text-[12px] text-muted tabular">
                  {blueprints === 0
                    ? t.noBlueprint
                    : done === undefined
                      ? text.snapshot.notRead
                      : `${formatNumber(done)} / ${formatNumber(blueprints)}`}
                </span>
              </span>
              <Bar value={counted ? done / blueprints : 0} className="h-[3px]" />
            </button>
          )
        })}
      </div>
    </aside>
  )
}
