// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  LayoutGrid,
  type LucideIcon,
  Table,
} from "lucide-react"
import { useMemo } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { GlyphIcon } from "@/components/GlyphIcon"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { SnapshotLine } from "@/components/SnapshotLine"
import { ViewToggle } from "@/components/ViewToggle"
import { WEAPON_TYPE_ICONS, WEAPON_TYPES } from "@/domain/elements"
import { useEmptyBody } from "@/features/overview/emptyBody"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { useWeaponListStore, type WeaponView } from "@/stores/weaponListStore"
import { visibleWeapons, WEAPON_SORTS, type WeaponRow, weaponRows } from "./order"
import { WeaponCards } from "./WeaponCards"
import { WeaponTable } from "./WeaponTable"

const t = text.weapons

const VIEWS: readonly { value: WeaponView; label: string; icon: LucideIcon }[] = [
  { value: "cards", label: text.views.cards, icon: LayoutGrid },
  { value: "table", label: text.views.table, icon: Table },
]

const DIRECTIONS: readonly { value: "desc" | "asc"; label: string; icon: LucideIcon }[] = [
  { value: "desc", label: t.directions.desc, icon: ArrowDownWideNarrow },
  { value: "asc", label: t.directions.asc, icon: ArrowUpNarrowWide },
]

/**
 * The weapons: header, type filter, the equipped and level toggles, sort and view,
 * then the table or the cards. Blocks are direct children of the page's root
 * so they rise in one after another.
 */
export function WeaponsPage() {
  const snapshots = useSnapshotStore(s => s.snapshots)
  const loadError = useSnapshotStore(s => s.loadError)
  const emptyBody = useEmptyBody()
  const { snapshot, entry, account } = useCurrentAccount()
  const rows = useMemo(() => account && weaponRows(account.weapons), [account])
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-col">
        <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
        {rows && snapshot && <SnapshotLine snapshot={snapshot} parts={[subtitle(rows)]} />}
      </div>
      {loadError && !snapshots && (
        <Notice tone="err" title={text.overview.loadFailed} detail={loadError} />
      )}
      {snapshots?.length === 0 && <Notice title={text.overview.emptyTitle} detail={emptyBody} />}
      {snapshot && (!snapshot.hasRaw || entry?.status === "summaryOnly") && (
        <Notice title={text.snapshot.summaryOnly} />
      )}
      {entry?.status === "failed" && (
        <Notice tone="err" title={text.snapshot.loadFailed} detail={entry.message} />
      )}
      {rows && (rows.length === 0 ? <EmptyState>{t.empty}</EmptyState> : <Weapons rows={rows} />)}
    </div>
  )
}

function subtitle(rows: readonly WeaponRow[]) {
  const equipped = rows.filter(row => row.weapon.location !== "").length
  return t.summary(formatNumber(equipped), formatNumber(rows.length))
}

/** The toolbar and the table or the cards. */
function Weapons({ rows }: { rows: readonly WeaponRow[] }) {
  const type = useWeaponListStore(s => s.type)
  const onlyEquipped = useWeaponListStore(s => s.onlyEquipped)
  const onlyFree = useWeaponListStore(s => s.onlyFree)
  const onlyUnleveled = useWeaponListStore(s => s.onlyUnleveled)
  const query = useWeaponListStore(s => s.query)
  const sort = useWeaponListStore(s => s.sort)
  const desc = useWeaponListStore(s => s.desc)
  const view = useWeaponListStore(s => s.view)
  const shown = useMemo(
    () => visibleWeapons(rows, { type, onlyEquipped, onlyFree, onlyUnleveled, query, sort, desc }),
    [rows, type, onlyEquipped, onlyFree, onlyUnleveled, query, sort, desc],
  )
  const {
    setOnlyEquipped,
    setOnlyFree,
    setOnlyUnleveled,
    setQuery,
    setSort,
    setDesc,
    setView,
    reset,
  } = useWeaponListStore.getState()
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TypeFilter />
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={query} label={t.search} onChange={setQuery} />
          <CheckboxField checked={onlyEquipped} label={t.onlyEquipped} onChange={setOnlyEquipped} />
          <CheckboxField checked={onlyFree} label={t.onlyFree} onChange={setOnlyFree} />
          <CheckboxField
            checked={onlyUnleveled}
            label={t.onlyUnleveled}
            onChange={setOnlyUnleveled}
          />
          <LabeledSelect
            label={t.sort}
            value={sort}
            options={WEAPON_SORTS.map(option => ({ value: option, label: t.sorts[option] }))}
            onChange={value => {
              const picked = WEAPON_SORTS.find(option => option === value)
              if (picked) setSort(picked)
            }}
          />
          <ViewToggle
            label={t.direction}
            value={desc ? "desc" : "asc"}
            options={DIRECTIONS}
            onChange={value => setDesc(value === "desc")}
          />
          <ViewToggle label={text.views.label} value={view} options={VIEWS} onChange={setView} />
          <ShownCount shown={shown.length} total={rows.length} format={t.shown} />
        </div>
      </div>
      {shown.length > 0 ? (
        view === "cards" ? (
          <WeaponCards rows={shown} />
        ) : (
          <WeaponTable rows={shown} />
        )
      ) : onlyFree && !onlyUnleveled && type === null && query.trim() === "" ? (
        <EmptyState>{t.allEquipped}</EmptyState>
      ) : (
        <EmptyState action={<ClearFilters onPress={reset} />}>{t.none}</EmptyState>
      )}
    </>
  )
}

function TypeFilter() {
  const type = useWeaponListStore(s => s.type)
  const { setType } = useWeaponListStore.getState()
  return (
    <fieldset aria-label={t.byType} className="flex flex-wrap gap-1.5">
      <FilterChip pressed={type === null} onPress={() => setType(null)}>
        {t.all}
      </FilterChip>
      {WEAPON_TYPES.map(option => (
        <FilterChip key={option} pressed={type === option} onPress={() => setType(option)}>
          <GlyphIcon icon={WEAPON_TYPE_ICONS[option]} className="size-5" />
          {text.game.weaponTypes[option]}
        </FilterChip>
      ))}
    </fieldset>
  )
}
