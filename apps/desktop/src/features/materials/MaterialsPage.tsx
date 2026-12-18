// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { memo, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { ClearFilters, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { SnapshotLine } from "@/components/SnapshotLine"
import type { Account } from "@/domain/account"
import { MATERIAL_TABS, type MaterialTab } from "@/domain/names"
import { buildBuckets } from "@/domain/trend"
import { useEmptyBody } from "@/features/overview/emptyBody"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { useBatches } from "@/lib/useBatches"
import { useListGlide } from "@/lib/useListGlide"
import { useNow } from "@/lib/useNow"
import { useAccountStore, useCurrentAccount, usePreviousAccount } from "@/stores/accountStore"
import { useMaterialListStore } from "@/stores/materialListStore"
import { usePinnedMaterialsStore } from "@/stores/pinnedMaterialsStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { useMaterialHistory } from "./history"
import { ItemTrend } from "./ItemTrend"
import { MaterialCard } from "./MaterialCard"
import { MaterialTile } from "./MaterialTile"
import {
  type MaterialGroup,
  type MaterialRow,
  materialRow,
  materialRows,
  otherTabs,
  tabCounts,
  tabGroups,
  takeRows,
  visibleRows,
} from "./order"

const t = text.materials
/** Cards already drawn are skipped when the filters change: their rows stay the same. */
const Card = memo(MaterialCard)
const Tile = memo(MaterialTile)
const NO_PINS: readonly string[] = []
/** The days a pinned card's small line covers. */
const SPARK_DAYS = 30

/** What every card needs besides its row: whether it is pinned, and what pressing it does. */
type CardActions = {
  /** Null for an account without a UID, whose pins could not be kept. */
  pins: ReadonlySet<string> | null
  onOpen: (key: string) => void
  onPin: (key: string) => void
}

/**
 * The materials in tabs, by game type, with the change since the previous
 * snapshot. Header, the toolbar with the tabs, then one block per type, as
 * direct children of the page's root so they rise in one after another.
 */
export function MaterialsPage() {
  const snapshots = useSnapshotStore(s => s.snapshots)
  const loadError = useSnapshotStore(s => s.loadError)
  const emptyBody = useEmptyBody()
  const { snapshot, entry, account } = useCurrentAccount()
  const previous = usePreviousAccount()
  // An older export without materials has nothing to compare with.
  const compared = previous?.materials.size === 0 ? null : previous
  // Nothing shows until the older account is read: the rows it adds would push the others.
  const rows = useMemo(
    () => (account && compared !== undefined ? materialRows(account, compared) : undefined),
    [account, compared],
  )
  const hasCompared = compared != null
  const uid = snapshot?.uid ?? null
  const pinEntry = usePinnedMaterialsStore(s => (uid === null ? undefined : s.byUid[uid]))
  useEffect(() => {
    if (uid !== null) void usePinnedMaterialsStore.getState().load(uid)
  }, [uid])
  const pinKeys = pinEntry?.status === "ready" ? pinEntry.keys : NO_PINS
  const pins = useMemo(
    () => (uid === null || pinEntry?.status !== "ready" ? null : new Set(pinKeys)),
    [uid, pinEntry?.status, pinKeys],
  )
  const onPin = useCallback(
    (key: string) => {
      if (uid !== null) usePinnedMaterialsStore.getState().toggle(uid, key)
    },
    [uid],
  )
  const [opened, setOpened] = useState<{ key: string; open: boolean }>()
  const onOpen = useCallback((key: string) => setOpened({ key, open: true }), [])
  const actions = useMemo(() => ({ pins, onOpen, onPin }), [pins, onOpen, onPin])
  const openedRow =
    opened && account
      ? (rows?.find(row => row.key === opened.key) ??
        materialRow(opened.key, account, compared ?? null))
      : undefined
  return (
    // No bottom padding: the pinned panel, last, is held 12 px up (bottom-3) into the gap above it
    // even at the end, so it never moves as the page scrolls; at its own place it would jump.
    <div className="flex min-h-full flex-col gap-4 px-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
          {rows && snapshot && (
            <SnapshotLine
              snapshot={snapshot}
              parts={[
                t.summary(formatNumber(rows.length)),
                hasCompared ? t.compared : t.notCompared,
              ]}
            />
          )}
        </div>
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
      {pinEntry?.status === "failed" && (
        <Notice tone="err" title={t.pinsFailed} detail={pinEntry.error ?? undefined} />
      )}
      {pinEntry?.saveError && (
        <Notice tone="err" title={t.pinsSaveFailed} detail={pinEntry.saveError} />
      )}
      {rows &&
        (rows.length === 0 ? (
          <EmptyState>{t.empty}</EmptyState>
        ) : (
          <Tabbed rows={rows} hasCompared={hasCompared} actions={actions} />
        ))}
      {rows && account && rows.length > 0 && (
        <PinnedFrame shown={pinKeys.join()}>
          {pinKeys.length > 0 && (
            <Pinned
              keys={pinKeys}
              account={account}
              compared={compared ?? null}
              actions={actions}
            />
          )}
        </PinnedFrame>
      )}
      <ItemTrend
        row={openedRow}
        isOpen={opened?.open === true && openedRow !== undefined}
        onClose={() => setOpened(before => before && { ...before, open: false })}
        pinned={pins && openedRow ? pins.has(openedRow.key) : null}
        onPin={onPin}
      />
    </div>
  )
}

/**
 * Keeps the pinned block at the bottom of the window, over the lists as they
 * scroll, and slides it to its new height as items are pinned or unpinned, its
 * first and last included.
 */
function PinnedFrame({ shown, children }: { shown: string; children: ReactNode }) {
  const frame = useListGlide<HTMLDivElement>(shown)
  return (
    <div ref={frame} className="sticky bottom-3 z-10 mt-auto">
      {children}
    </div>
  )
}

type PinnedProps = {
  /** Oldest pinned first, as they show. */
  keys: readonly string[]
  account: Account
  compared: Account | null
  actions: CardActions
}

/**
 * The pinned items, whatever the tab and the filters, each with a small line
 * of its recent days once the kept exports are read.
 */
function Pinned({ keys, account, compared, actions }: PinnedProps) {
  const history = useMaterialHistory(keys)
  const now = useNow()
  const trends = useMemo(() => {
    if (history.status !== "ready") return undefined
    return new Map(
      [...history.points].map(([key, points]) => [
        key,
        buildBuckets(points, "day", SPARK_DAYS, now),
      ]),
    )
  }, [history, now])
  // Built once per change, so the cards' memo can skip them.
  const rows = useMemo(
    () => keys.map(key => materialRow(key, account, compared)),
    [keys, account, compared],
  )
  return (
    <section
      data-glide
      aria-label={t.pinned}
      className="glass relative flex flex-col gap-2.5 rounded-[16px] border border-border bg-(--overlay-glass,var(--overlay)) p-3 shadow-(--pop-shadow)"
    >
      <div className="flex items-baseline gap-2">
        <h2 className="font-semibold text-[15px]">{t.pinned}</h2>
        <span className="text-[12px] text-muted tabular">{t.kinds(formatNumber(keys.length))}</span>
      </div>
      {/*
        Two rows of cards (136 px each, with the gap and the room kept around
        them for the focus ring), one in a window under 900 px high, where two
        would cover half the list, sliding between the two; more scroll inside.
      */}
      <ul className="-m-1 grid max-h-[290px] grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5 overflow-y-auto overscroll-contain p-1 transition-[max-height] duration-450 ease-(--mg-ease-resize) motion-reduce:transition-none [@media(max-height:899px)]:max-h-[144px]">
        {rows.map(row => (
          <Card
            key={row.key}
            row={row}
            onOpen={actions.onOpen}
            onPin={actions.onPin}
            trend={trends?.get(row.key)}
          />
        ))}
      </ul>
    </section>
  )
}

/** The tabs, then the selected one's blocks; the count beside them is of the tab picked. */
type TabbedProps = { rows: readonly MaterialRow[]; hasCompared: boolean; actions: CardActions }

function Tabbed({ rows, hasCompared, actions }: TabbedProps) {
  const token = useAccountStore(s => s.shownAccount)
  const chosen = useAccountStore(s => s.shownSelected)
  // Hidden with nothing to compare with, "only changed" keeps everything then.
  const onlyChanged = useMaterialListStore(s => s.onlyChanged) && hasCompared
  const query = useMaterialListStore(s => s.query)
  const tab = useMaterialListStore(s => s.tab)
  const shown = useMemo(() => visibleRows(rows, { onlyChanged, query }), [rows, onlyChanged, query])
  const totals = useMemo(() => tabCounts(rows), [rows])
  const counts = useMemo(() => tabCounts(shown), [shown])
  const groups = useMemo(() => tabGroups(shown, tab), [shown, tab])
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tab={tab} />
        <Toolbar
          hasCompared={hasCompared}
          shown={counts.get(tab) ?? 0}
          total={totals.get(tab) ?? 0}
        />
      </div>
      <Groups
        groups={groups}
        label={t.tabs[tab]}
        elsewhere={otherTabs(counts, tab)}
        filtered={onlyChanged || query !== ""}
        resetOn={[token, chosen, tab, onlyChanged, query]}
        actions={actions}
      />
    </>
  )
}

type ToolbarProps = { hasCompared: boolean; shown: number; total: number }

/** "Only changed" shows only when there is something to compare with. */
function Toolbar({ hasCompared, shown, total }: ToolbarProps) {
  const onlyChanged = useMaterialListStore(s => s.onlyChanged)
  const query = useMaterialListStore(s => s.query)
  const { setOnlyChanged, setQuery } = useMaterialListStore.getState()
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SearchBox value={query} label={t.search} onChange={setQuery} />
      {hasCompared && (
        <CheckboxField checked={onlyChanged} label={t.onlyChanged} onChange={setOnlyChanged} />
      )}
      <ShownCount shown={shown} total={total} format={t.shown} />
    </div>
  )
}

/**
 * Pressed chips in a fieldset, as the other pages' filters are: ARIA tabs
 * would also need arrow keys to move between them.
 */
function Tabs({ tab }: { tab: MaterialTab }) {
  const { setTab } = useMaterialListStore.getState()
  return (
    <fieldset aria-label={t.byTab} className="flex flex-wrap gap-1.5">
      {MATERIAL_TABS.map(option => (
        <FilterChip key={option} pressed={tab === option} onPress={() => setTab(option)}>
          {t.tabs[option]}
        </FilterChip>
      ))}
    </fieldset>
  )
}

type GroupsProps = {
  groups: readonly MaterialGroup[]
  label: string
  /** The account, the snapshot chosen and the filters: the batches start over when one changes. */
  resetOn: readonly unknown[]
  /** What the other tabs keep, offered when this one keeps nothing. */
  elsewhere?: { count: number; best: MaterialTab }
  /** Whether a filter or the search is set, so clearing them is offered. */
  filtered: boolean
  actions: CardActions
}

/** The tab's blocks, or a note when the filters leave none; drawn in batches like the artifact cards. */
function Groups({ groups, label, resetOn, elsewhere, filtered, actions }: GroupsProps) {
  const flat = useMemo(() => groups.flatMap(group => group.rows), [groups])
  const { visible, more, sentinel } = useBatches(flat, resetOn)
  if (groups.length === 0) {
    const { reset, setTab } = useMaterialListStore.getState()
    return (
      <EmptyState
        action={
          <>
            {filtered && <ClearFilters onPress={reset} />}
            {elsewhere && (
              <Button variant="ghost" size="sm" onPress={() => setTab(elsewhere.best)}>
                {t.elsewhere(formatNumber(elsewhere.count))}
              </Button>
            )}
          </>
        }
      >
        {t.none}
      </EmptyState>
    )
  }
  const blocks = takeRows(groups, visible.length).map(({ group, rows }) => (
    <section
      key={group.title ?? label}
      aria-label={group.title ?? label}
      className="flex flex-col gap-2.5"
    >
      {group.title !== undefined && (
        <div className="flex items-baseline gap-2">
          <h2 className="font-semibold text-[15px]">{group.title}</h2>
          <span className="text-[12px] text-muted tabular">
            {t.kinds(formatNumber(group.rows.length))}
          </span>
        </div>
      )}
      <ul className="grid grid-cols-[repeat(auto-fill,80px)] gap-2.5">
        {rows.map(row => (
          <Tile
            key={row.key}
            row={row}
            pinned={actions.pins?.has(row.key) ?? null}
            onOpen={actions.onOpen}
            onPin={actions.onPin}
          />
        ))}
      </ul>
    </section>
  ))
  return (
    <>
      {blocks}
      {more && <div ref={sentinel} aria-hidden className="h-px" />}
    </>
  )
}
