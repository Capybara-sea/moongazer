// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight } from "lucide-react"
import { ColumnHeader } from "@/components/ColumnHeader"
import { DoneBadge } from "@/components/DoneBadge"
import { ClearFilters, EmptyLine } from "@/components/EmptyState"
import { Fold } from "@/components/Fold"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import {
  COMPANION_PRIMOGEMS,
  type CompanionStatus,
  type FurnishingView,
  isOwned,
  type SetRow,
} from "@/domain/furnishing"
import { lookup } from "@/domain/names"
import { lang, text } from "@/i18n"
import { cn } from "@/lib/cn"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { type SetPlace, type SetSortKey, useRealmListStore } from "@/stores/realmListStore"
import { Coins, SetDetail } from "./FurnishingDetail"
import { keptSets, listedCharacters, listedSets, nothingKept } from "./furnishingLists"

const t = text.furnishingPage
const GRID = "grid grid-cols-[44px_minmax(140px,1fr)_200px_300px_72px_16px] gap-3"
const PLACES: SetPlace[] = ["all", "indoor", "outdoor"]

const craftable = (row: SetRow) => row.units.filter(u => u.getting === "craft").length

/** The bag column sorts by what the set lacks, or without the bag by the kinds to craft. */
const sortValues = (bag: boolean): SortValues<SetRow, SetSortKey> => ({
  name: r => r.info.name,
  short: r => (bag ? r.short?.pieces : craftable(r)),
  claimable: r => r.claimable,
})

/**
 * What an empty list says: nothing left in the filter, or nothing the search and filter find,
 * which offers to clear them.
 */
function Empty({ text: said }: { text: string }) {
  const action =
    said === t.none || said === t.noneCharacters ? (
      <ClearFilters onPress={useRealmListStore.getState().resetSets} />
    ) : undefined
  return <EmptyLine action={action}>{said}</EmptyLine>
}

export function SetList({ view }: { view: FurnishingView }) {
  const filter = useRealmListStore(s => s.sets)
  const query = useRealmListStore(s => s.query)
    .trim()
    .toLowerCase()
  const place = useRealmListStore(s => s.place)
  const sort = useRealmListStore(s => s.setSort)
  const rows = sortRows(
    listedSets(keptSets(view.rows, filter), query, place),
    sort,
    sortValues(view.bag),
  )
  const open = useRealmListStore(s => s.open)
  const { setOpen } = useRealmListStore.getState()
  return (
    <Panel className="gap-0 p-2">
      <SetHeader bag={view.bag} />
      {rows.length === 0 && <Empty text={nothingKept(view, filter) ?? t.none} />}
      {rows.map(row => {
        const opened = open === row.info.id
        return (
          <div key={row.info.id} className="border-border border-b last:border-b-0">
            <button
              type="button"
              aria-expanded={opened}
              aria-controls={`set-${row.info.id}`}
              onClick={() => setOpen(opened ? null : row.info.id)}
              className={cn(
                GRID,
                "w-full cursor-pointer items-center rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-surface-secondary motion-reduce:transition-none",
              )}
            >
              <GameIcon
                icon={row.info.icon}
                label={row.info.name}
                className={cn("size-11 rounded-[10px]", iconTone(4))}
              />
              <SetName row={row} />
              <SetState row={row} bag={view.bag} />
              <span className="flex flex-wrap justify-end gap-1.5">
                {row.companions.map(c => (
                  <Companion key={c.event} character={c.character} status={c.status} />
                ))}
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-right font-semibold text-(--gold-fg) text-[13px] tabular",
                  lang === "en" ? "w-[104px]" : "w-[72px]",
                )}
              >
                {row.claimable > 0 && t.claimable(row.claimable * COMPANION_PRIMOGEMS)}
              </span>
              <ChevronRight
                size={16}
                aria-hidden
                className={cn("mg-fold-arrow text-muted", opened && "rotate-90")}
              />
            </button>
            <Fold open={opened} id={`set-${row.info.id}`}>
              <SetDetail row={row} bag={view.bag} coins={view.coins} />
            </Fold>
          </div>
        )
      })}
    </Panel>
  )
}

/** The set list's column headers, lined up with its rows' grid. */
function SetHeader({ bag }: { bag: boolean }) {
  const place = useRealmListStore(s => s.place)
  const sort = useRealmListStore(s => s.setSort)
  const { setPlace, setSetSort } = useRealmListStore.getState()
  const sortBy = (key: SetSortKey, firstDesc = false) => ({
    key,
    sort,
    onSort: setSetSort,
    firstDesc,
  })
  const placeLabel = (of: SetPlace) =>
    of === "all" ? t.setFilters.all : of === "indoor" ? t.indoor : t.outdoor
  return (
    <div className={cn(GRID, "border-border border-b px-2.5")}>
      <ColumnHeader
        asDiv
        label={t.setColumns.set}
        className="col-span-2 px-0"
        sortBy={sortBy("name")}
        filterBy={{
          value: place,
          options: PLACES.map(value => ({ value, label: placeLabel(value) })),
          onPick: value => setPlace(PLACES.find(p => p === value) ?? "all"),
        }}
      />
      <ColumnHeader
        asDiv
        label={bag ? t.setColumns.bag : t.setColumns.craft}
        className="px-0"
        sortBy={sortBy("short", !bag)}
      />
      <ColumnHeader asDiv end label={t.setColumns.companions} className="px-0" />
      <ColumnHeader
        asDiv
        end
        label={t.setColumns.primogems}
        className="flex justify-end whitespace-nowrap px-0"
        sortBy={sortBy("claimable", true)}
      />
    </div>
  )
}

function SetName({ row }: { row: SetRow }) {
  const pieces = row.units.reduce((sum, u) => sum + u.need, 0)
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-semibold text-[14px]">{row.info.name}</span>
      <span
        className={cn("truncate text-[12px] tabular", row.learned ? "text-muted" : "text-(--warn)")}
      >
        {row.learned ? (
          `${row.info.outdoor ? t.outdoor : t.indoor} · ${t.kinds(row.units.length, pieces)}`
        ) : (
          <>
            {t.notLearned}
            {row.info.price !== undefined && (
              <>
                {" · "}
                <Coins amount={row.info.price} />
              </>
            )}
          </>
        )}
      </span>
    </span>
  )
}

/** Whether the bag holds the set whole; without the bag, how many kinds can be made. */
function SetState({ row, bag }: { row: SetRow; bag: boolean }) {
  if (!bag || !row.short) {
    return (
      <span className="text-[12px] text-muted tabular">{t.craftableKinds(craftable(row))}</span>
    )
  }
  if (row.short.kinds === 0) {
    return <span className="text-(--ok) text-[13px]">{t.complete}</span>
  }
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-[13px] tabular">{t.short(row.short.kinds, row.short.pieces)}</span>
      <span className="truncate text-[12px] text-muted tabular">
        {t.shortHow(row.short.buy, row.short.blueprint)}
      </span>
    </span>
  )
}

/** Each status's look: to claim ringed in gold, claimed faded with a check, not owned gray and dashed. */
const COMPANION_LOOKS: Record<CompanionStatus, string> = {
  claimable: "ring-2 ring-(--gold-fg)",
  claimed: "opacity-50",
  notOwned: "border border-(--field-border) border-dashed grayscale opacity-60",
}

/** The same for a character's sets. */
const SET_LOOKS: Record<CompanionStatus, string> = {
  claimable: "border-(--gold-fg)",
  claimed: "border-border text-muted",
  notOwned: "border-(--field-border) border-dashed text-muted",
}

/** A companion of the set, styled by its reward's status; the tip names both. */
function Companion({ character, status }: { character: string; status: CompanionStatus }) {
  const { name, icon } = lookup("characters", character)
  return (
    <span className="relative flex-none">
      <GameIcon
        icon={icon}
        label={`${name} · ${t.companionStatus[status]}`}
        className={cn("size-7 rounded-full bg-surface-secondary", COMPANION_LOOKS[status])}
      />
      {status === "claimed" && <DoneBadge />}
    </span>
  )
}

/** Each companion of the filtered sets, and those sets by their reward's status. */
export function CharacterList({ view }: { view: FurnishingView }) {
  const filter = useRealmListStore(s => s.sets)
  const query = useRealmListStore(s => s.query)
    .trim()
    .toLowerCase()
  const people = listedCharacters(keptSets(view.rows, filter), query)
  if (people.length === 0) {
    return (
      <Panel className="p-2">
        <Empty text={nothingKept(view, filter) ?? t.noneCharacters} />
      </Panel>
    )
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
      {people.map(p => {
        const { name, icon } = lookup("characters", p.character)
        return (
          <Panel key={p.character} className="gap-2.5 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <GameIcon
                icon={icon}
                label={name}
                className={cn(
                  "size-9 rounded-full bg-surface-secondary",
                  !isOwned(p) && COMPANION_LOOKS.notOwned,
                )}
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-semibold text-[14px]">{name}</span>
                {p.claimable > 0 ? (
                  <span className="text-(--gold-fg) text-[12px] tabular">
                    {t.characterClaimable(p.claimable, p.claimable * COMPANION_PRIMOGEMS)}
                  </span>
                ) : (
                  <span className="text-[12px] text-muted">
                    {t.companionStatus[isOwned(p) ? "claimed" : "notOwned"]}
                  </span>
                )}
              </span>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {p.sets.map(set => (
                <li
                  key={set.info.id}
                  className={cn(
                    "flex items-center gap-1 rounded-[8px] border px-2 py-0.5 text-[12px]",
                    SET_LOOKS[set.status],
                  )}
                >
                  {set.status === "claimed" && (
                    <DoneBadge inline label={t.companionStatus.claimed} />
                  )}
                  {set.info.name}
                </li>
              ))}
            </ul>
          </Panel>
        )
      })}
    </div>
  )
}
