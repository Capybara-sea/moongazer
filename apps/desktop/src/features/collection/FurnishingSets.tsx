// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronDown } from "lucide-react"
import { DoneBadge } from "@/components/DoneBadge"
import { Fold } from "@/components/Fold"
import { GameIcon } from "@/components/GameIcon"
import { Panel } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import {
  byCharacter,
  COMPANION_PRIMOGEMS,
  type CompanionStatus,
  FURNISHING_SETS,
  type FurnishingView,
  type SetRow,
} from "@/domain/furnishing"
import { lookup } from "@/domain/names"
import { lang, text } from "@/i18n"
import { cn } from "@/lib/cn"
import { type SetFilter, useRealmListStore } from "@/stores/realmListStore"
import { SetDetail } from "./FurnishingDetail"

const t = text.furnishingPage

/** The companions whose reward can be claimed: owned, not claimed yet. */
function claimable(row: SetRow) {
  return row.companions.filter(c => c.status === "claimable")
}

/** Whether a name holds the search, `query` in lower case. */
const has = (name: string, query: string) => name.toLowerCase().includes(query)

/** The companions a row shows: only those to claim when the list is of those, else all. */
function shownCompanions(row: SetRow, filter: SetFilter) {
  return filter === "claimable" ? claimable(row) : row.companions
}

/** The sets the filter keeps, as the search leaves them. */
function shownRows(rows: SetRow[], filter: SetFilter, query: string) {
  return rows.filter(
    row =>
      (filter === "all" || (filter === "claimable" ? row.claimable > 0 : !row.learned)) &&
      (!query ||
        has(row.info.name, query) ||
        shownCompanions(row, filter).some(c => has(lookup("characters", c.character).name, query))),
  )
}

/** What an empty list says: nothing the search finds, or nothing left in the filter. */
function Empty({ text: said }: { text: string }) {
  return <p className="p-3 text-[13px] text-muted">{said}</p>
}

function emptyText(view: FurnishingView, filter: SetFilter, query: string) {
  if (query) return t.none
  if (filter === "claimable") return view.claimable > 0 ? t.none : t.allClaimed
  if (filter === "notLearned" && view.learned === FURNISHING_SETS.length) return t.allLearned
  return t.none
}

export function SetList({ view }: { view: FurnishingView }) {
  const filter = useRealmListStore(s => s.sets)
  const query = useRealmListStore(s => s.query)
    .trim()
    .toLowerCase()
  const rows = shownRows(view.rows, filter, query)
  const open = useRealmListStore(s => s.open)
  const { setOpen } = useRealmListStore.getState()
  return (
    <Panel className="gap-0 p-2">
      {rows.length === 0 && <Empty text={emptyText(view, filter, query)} />}
      {rows.map(row => {
        const opened = open === row.info.id
        return (
          <div key={row.info.id} className="border-border border-b last:border-b-0">
            <button
              type="button"
              aria-expanded={opened}
              aria-controls={`set-${row.info.id}`}
              onClick={() => setOpen(opened ? null : row.info.id)}
              className="grid w-full cursor-pointer grid-cols-[44px_minmax(140px,1fr)_200px_300px_72px_16px] items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-surface-secondary motion-reduce:transition-none"
            >
              <GameIcon
                icon={row.info.icon}
                label={row.info.name}
                className={cn("size-11 rounded-[10px]", iconTone(4))}
              />
              <SetName row={row} />
              <SetState row={row} bag={view.bag} />
              <span className="flex flex-wrap justify-end gap-1.5">
                {shownCompanions(row, filter).map(c => (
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
              <ChevronDown
                size={16}
                aria-hidden
                className={cn("mg-fold-arrow text-muted", opened && "rotate-180")}
              />
            </button>
            <Fold open={opened} id={`set-${row.info.id}`}>
              <SetDetail row={row} bag={view.bag} />
            </Fold>
          </div>
        )
      })}
    </Panel>
  )
}

function SetName({ row }: { row: SetRow }) {
  const pieces = row.units.reduce((sum, u) => sum + u.need, 0)
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-semibold text-[14px]">{row.info.name}</span>
      <span className={cn("text-[12px] tabular", row.learned ? "text-muted" : "text-(--warn)")}>
        {row.learned
          ? `${row.info.outdoor ? t.outdoor : t.indoor} · ${t.kinds(row.units.length, pieces)}`
          : t.notLearned}
      </span>
    </span>
  )
}

/** Whether the bag holds the set whole; without the bag, how many kinds can be made. */
function SetState({ row, bag }: { row: SetRow; bag: boolean }) {
  if (!bag || !row.short) {
    const craft = row.units.filter(u => u.getting === "craft").length
    return <span className="text-[12px] text-muted tabular">{t.craftableKinds(craft)}</span>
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

/** Each owned character with rewards left to claim, and the sets they are for; most first. */
export function CharacterList({ view }: { view: FurnishingView }) {
  const query = useRealmListStore(s => s.query)
    .trim()
    .toLowerCase()
  const people = byCharacter(view.rows).filter(
    p =>
      !query ||
      has(lookup("characters", p.character).name, query) ||
      p.sets.some(set => has(set.info.name, query)),
  )
  if (people.length === 0) {
    return (
      <Panel className="p-2">
        <Empty text={query || view.claimable > 0 ? t.noneCharacters : t.allClaimed} />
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
                className="size-9 rounded-full bg-surface-secondary"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-semibold text-[14px]">{name}</span>
                <span className="text-(--gold-fg) text-[12px] tabular">
                  {t.characterClaimable(p.sets.length, p.sets.length * COMPANION_PRIMOGEMS)}
                </span>
              </span>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {p.sets.map(set => (
                <li
                  key={set.info.id}
                  className="rounded-[8px] border border-(--gold-fg) px-2 py-0.5 text-[12px]"
                >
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
