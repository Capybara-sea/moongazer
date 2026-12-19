// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { memo, useMemo } from "react"
import { ColumnHeader } from "@/components/ColumnHeader"
import { CopyLink } from "@/components/CopyLink"
import { ClearFilters, EmptyLine } from "@/components/EmptyState"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone, RarityChip } from "@/components/RarityChip"
import {
  type BlueprintStatus,
  CODEX,
  type CodexFilters,
  type CodexRow,
} from "@/domain/furnishingCodex"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { useBatches } from "@/lib/useBatches"
import { useAccountStore } from "@/stores/accountStore"
import { type CodexSortKey, useFurnishingCodexStore } from "@/stores/furnishingCodexStore"
import { Coins, recipeText } from "./FurnishingDetail"

const t = text.furnishingCodexPage
/**
 * The header's and the rows' columns, without and with the bag's counts. Beside the categories in a
 * narrow window, the fixed columns give up room so the recipes do not wrap word by word.
 */
const GRID =
  "grid grid-cols-[34%_minmax(0,1fr)_164px] @max-[640px]:grid-cols-[34%_minmax(0,1fr)_104px]"
const GRID_BAG =
  "grid grid-cols-[34%_minmax(0,1fr)_88px_164px] @max-[640px]:grid-cols-[34%_minmax(0,1fr)_88px_104px]"
const RARITIES = [5, 4, 3, 2]
const PLACES = ["indoor", "outdoor"] as const
const ORIGINS = ["craft", "tubby", "other"] as const
const BLUEPRINTS = ["learned", "notLearned", "none"] as const
const BLUEPRINT_ORDER: BlueprintStatus[] = ["learned", "notLearned", "notRead", "none"]
const SORT_VALUES: SortValues<CodexRow, CodexSortKey> = {
  name: r => r.info.name,
  have: r => r.have,
  blueprint: r => BLUEPRINT_ORDER.indexOf(r.blueprint),
}
/** Rows already drawn are skipped when the filters change. */
const Row = memo(CodexTableRow)

type Props = {
  rows: CodexRow[]
  filters: CodexFilters
  /** The bag's counts were read. */
  bag: boolean
}

/**
 * The furnishings the filters leave, drawn in batches as the page scrolls. A grid rather than a
 * table, whose rows the browser could not skip while they are out of view.
 */
export function CodexTable({ rows, filters, bag }: Props) {
  const sort = useFurnishingCodexStore(s => s.sort)
  const token = useAccountStore(s => s.shownAccount)
  const chosen = useAccountStore(s => s.shownSelected)
  const { setSort, setFilters, reset } = useFurnishingCodexStore.getState()
  const sorted = useMemo(() => sortRows(rows, sort, SORT_VALUES), [rows, sort])
  const { visible, more, sentinel } = useBatches(sorted, [token, chosen, filters, sort])
  const sortBy = (key: CodexSortKey, firstDesc = false) => ({
    key,
    sort,
    onSort: setSort,
    firstDesc,
  })
  return (
    <Panel className="gap-0 p-2">
      <div className={bag ? GRID_BAG : GRID}>
        <ColumnHeader
          asDiv
          label={t.columns.item}
          sortBy={sortBy("name")}
          searchBy={{
            value: filters.query,
            label: t.search,
            onChange: query => setFilters({ query }),
          }}
          count={{ shown: rows.length, total: CODEX.length }}
          filterBy={{
            title: t.rarity,
            picks: filters.rarity,
            all: t.allRarities,
            options: RARITIES.map(value => ({ value, label: text.characters.rarity(value) })),
            onPick: rarity => setFilters({ rarity }),
          }}
          alsoFilterBy={{
            title: t.placeLabel,
            picks: filters.place,
            all: t.places.all,
            options: PLACES.map(value => ({ value, label: t.places[value] })),
            onPick: place => setFilters({ place }),
          }}
        />
        <ColumnHeader
          asDiv
          label={t.columns.origin}
          filterBy={{
            picks: filters.origin,
            all: t.origins.all,
            options: ORIGINS.map(value => ({ value, label: t.origins[value] })),
            onPick: origin => setFilters({ origin }),
          }}
        />
        {bag && <ColumnHeader asDiv label={t.columns.have} end sortBy={sortBy("have", true)} />}
        <ColumnHeader
          asDiv
          label={t.columns.status}
          end
          sortBy={sortBy("blueprint")}
          filterBy={{
            picks: filters.blueprint,
            all: t.blueprints.all,
            options: BLUEPRINTS.map(value => ({ value, label: t.blueprints[value] })),
            onPick: blueprint => setFilters({ blueprint }),
          }}
        />
      </div>
      <ul aria-label={text.collection.furnishing.title} className="text-[13px]">
        {visible.map(row => (
          <Row key={row.id} row={row} />
        ))}
      </ul>
      {more && <div ref={sentinel} aria-hidden />}
      {rows.length === 0 && (
        <EmptyLine
          action={<ClearFilters onPress={reset} />}
          className="border-border border-t px-3"
        >
          {t.noMatch}
        </EmptyLine>
      )}
    </Panel>
  )
}

const STATUS_TONES: Record<BlueprintStatus, string> = {
  learned: "text-(--ok)",
  notLearned: "text-(--warn)",
  none: "text-muted",
  notRead: "text-muted",
}

function CodexTableRow({ row }: { row: CodexRow }) {
  const { info, have } = row
  return (
    <li
      className={cn(
        have === undefined ? GRID : GRID_BAG,
        "items-center border-border border-t py-1.5 [contain-intrinsic-size:auto_71px] [content-visibility:auto]",
      )}
    >
      <div className="flex min-w-0 items-center gap-2 px-3">
        <GameIcon
          icon={info.icon}
          label={info.name}
          className={cn("size-9 rounded-[6px]", iconTone(info.rarity))}
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <CopyLink
            value={info.name}
            label={text.furnishingPage.copyName}
            copiedLabel={text.furnishingPage.copied}
            className="text-inherit"
          />
          <span className="flex items-center gap-1.5 text-[12px] text-muted">
            <RarityChip rarity={info.rarity} />
            <span className="min-w-0">{t.kindLine(row)}</span>
          </span>
        </span>
      </div>
      <Origin row={row} />
      {have !== undefined && (
        <span className={cn("px-3 text-right tabular", have === 0 && "text-muted")}>
          <span className="sr-only">{t.columns.have} </span>
          {formatNumber(have)}
        </span>
      )}
      <span className="flex flex-col px-3 text-right">
        <span className={STATUS_TONES[row.blueprint]}>{t.blueprints[row.blueprint]}</span>
        {row.blueprint === "none" && !have && (
          <span className="text-[12px] text-muted">
            {have === undefined ? t.bagNotRead : t.maybePlaced}
          </span>
        )}
      </span>
    </li>
  )
}

/** How it is come by: the recipe, where the game says it or its blueprint is found, the price. */
function Origin({ row }: { row: CodexRow }) {
  const { info, origin } = row
  const amount = origin === "craft" ? info.blueprintPrice : info.price
  return (
    <span className="flex min-w-0 flex-col px-3">
      {origin === "craft" && <span>{recipeText(info)}</span>}
      <span className={cn(origin === "craft" && "text-[12px] text-muted")}>
        {text.furnishingPage.sources(info.source ?? [])}
      </span>
      {amount !== undefined && (
        <span className="mt-0.5 flex items-center text-[12px] text-muted">
          {origin === "craft" ? text.furnishingPage.blueprintPrice : text.furnishingPage.price}
          <Coins amount={amount} />
        </span>
      )}
    </span>
  )
}
