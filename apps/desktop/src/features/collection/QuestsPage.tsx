// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight, Split } from "lucide-react"
import { useId, useMemo } from "react"
import { Bar } from "@/components/Bar"
import { ColumnHeader } from "@/components/ColumnHeader"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Fold } from "@/components/Fold"
import { GlyphIcon } from "@/components/GlyphIcon"
import { Panel } from "@/components/Panel"
import { RollingNumber } from "@/components/RollingNumber"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { CITIES } from "@/domain/overviewData"
import {
  listedQuests,
  QUEST_KINDS,
  type QuestItem,
  type QuestRow,
  type QuestStatus,
  type QuestView,
  questItems,
  questView,
} from "@/domain/quests"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { useCurrentAccount } from "@/stores/accountStore"
import { type QuestSortKey, useQuestListStore } from "@/stores/questListStore"
import { AccountNotices, BackLink } from "./parts"

const t = text.questPage
const STATUSES: QuestStatus[] = ["todo", "progress", "done"]
const SORT_VALUES: SortValues<QuestItem, QuestSortKey> = {
  name: i => i.series ?? i.rows[0]?.info.title,
  city: i => i.city,
  progress: i => (i.total > 0 ? i.done / i.total : undefined),
  status: i => (i.status ? STATUSES.indexOf(i.status) : undefined),
}
/** Arrow, name, city, progress and status. */
const GRID = "grid grid-cols-[14px_minmax(0,1fr)_96px_72px_96px] items-center gap-x-3"
const STATUS_TONES: Record<QuestStatus, string> = {
  done: "text-(--ok)",
  progress: "text-(--warn)",
  todo: "text-muted",
}
const cityName = (id: number | undefined) =>
  CITIES.find(city => city.id === id)?.name ?? text.number.missing

/** The Archon Quests, story quests, world quests and hangouts, and which the account has done. */
export function QuestsPage() {
  const { snapshot, account } = useCurrentAccount()
  const view = useMemo(() => (account ? questView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <div className="flex flex-col gap-0.5">
        <h1 className="font-semibold text-[20px] leading-[1.3]">{t.title}</h1>
        {snapshot && view && (
          <span className="text-[12px] text-muted tabular">
            {[
              t.summary(view.rows.length),
              text.characters.snapshotAt(formatDateTime(snapshot.takenAt)),
            ].join(" · ")}
          </span>
        )}
      </div>
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && <Stats view={view} />}
      {view && <Toolbar view={view} />}
      {view && <Table view={view} />}
    </div>
  )
}

function Stats({ view }: { view: QuestView }) {
  return (
    <Panel
      aria-label={t.stats}
      className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4 p-4"
    >
      {QUEST_KINDS.map(kind => {
        const of = view.kinds[kind]
        return (
          <div key={kind} className="flex flex-col gap-1.5">
            <span className="text-[12px] text-muted">{t.kinds[kind]}</span>
            {of ? (
              <>
                <span className="font-semibold text-[20px] tabular">
                  <RollingNumber value={of.done} />{" "}
                  <span className="font-normal text-[14px] text-muted">
                    / {formatNumber(of.total)}
                  </span>
                </span>
                <Bar value={of.total > 0 ? of.done / of.total : 0} className="h-1.5" />
                {kind === "hangout" && view.endings && (
                  <span className="text-[12px] text-muted tabular">
                    {t.endings(view.endings.claimed, view.endings.total)}
                  </span>
                )}
              </>
            ) : (
              <span className="font-semibold text-[20px]">{t.hangoutsNotRead}</span>
            )}
          </div>
        )
      })}
    </Panel>
  )
}

function Toolbar({ view }: { view: QuestView }) {
  const kind = useQuestListStore(s => s.kind)
  const city = useQuestListStore(s => s.city)
  const status = useQuestListStore(s => s.status)
  const query = useQuestListStore(s => s.query)
  const { setKind, setQuery } = useQuestListStore.getState()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <fieldset aria-label={t.kindLabel} className="flex flex-wrap gap-1.5">
        <FilterChip pressed={kind === "all"} onPress={() => setKind("all")}>
          {t.all}
        </FilterChip>
        {QUEST_KINDS.map(k => {
          const of = view.kinds[k]
          return (
            <FilterChip key={k} pressed={kind === k} onPress={() => setKind(k)}>
              {t.kinds[k]}
              {of && <span className="tabular opacity-70">{t.progress(of.done, of.total)}</span>}
            </FilterChip>
          )
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} label={t.search} onChange={setQuery} />
        <ShownCount
          shown={listedQuests(view, { kind, city, status, query }).length}
          total={view.rows.length}
          format={t.shown}
        />
      </div>
    </div>
  )
}

function Table({ view }: { view: QuestView }) {
  const kind = useQuestListStore(s => s.kind)
  const city = useQuestListStore(s => s.city)
  const status = useQuestListStore(s => s.status)
  const query = useQuestListStore(s => s.query)
  const sort = useQuestListStore(s => s.sort)
  const open = useQuestListStore(s => s.open)
  const items = useMemo(
    () => sortRows(questItems(view, { kind, city, status, query }), sort, SORT_VALUES),
    [view, kind, city, status, query, sort],
  )
  const store = useQuestListStore.getState()
  const sortBy = (key: QuestSortKey) => ({ key, sort, onSort: store.setSort })
  const cities = [
    { value: "all", label: t.all },
    ...CITIES.map(c => ({ value: String(c.id), label: c.name })),
    { value: "other", label: t.other },
  ]
  const statuses = [
    { value: "all", label: t.all },
    ...STATUSES.map(value => ({ value, label: t.status[value] ?? value })),
  ]
  const searching = query.trim() !== ""
  return (
    <Panel className="gap-0 p-2 text-[13px]">
      <div className={cn(GRID, "px-2.5")}>
        <ColumnHeader
          asDiv
          label={t.columns.name}
          className="col-span-2 px-0"
          sortBy={sortBy("name")}
        />
        <ColumnHeader
          asDiv
          label={t.columns.city}
          className="px-0"
          sortBy={sortBy("city")}
          filterBy={{ value: city, options: cities, onPick: store.setCity }}
        />
        <ColumnHeader
          asDiv
          end
          label={t.columns.progress}
          className="px-0"
          sortBy={{ ...sortBy("progress"), firstDesc: true }}
        />
        <ColumnHeader
          asDiv
          end
          label={t.columns.status}
          className="px-0"
          sortBy={sortBy("status")}
          filterBy={{
            value: status,
            options: statuses,
            onPick: value => store.setStatus(STATUSES.find(s => s === value) ?? "all"),
          }}
        />
      </div>
      {items.map(item =>
        item.series ? (
          <SeriesLines
            key={item.key}
            item={item}
            tagged={kind === "all"}
            opened={searching || open.has(item.key)}
            onToggle={() => store.toggle(item.key)}
          />
        ) : item.choice ? (
          <ChoiceLines key={item.key} item={item} tagged={kind === "all"} />
        ) : (
          item.rows[0] && <QuestLine key={item.key} row={item.rows[0]} tagged={kind === "all"} />
        ),
      )}
      {items.length === 0 && (
        <EmptyLine
          action={<ClearFilters onPress={store.reset} />}
          className="border-border border-t px-2.5"
        >
          {t.noMatch}
        </EmptyLine>
      )}
      <p className="border-border border-t px-2.5 pt-2 pb-1 text-[12px] text-muted">{t.note}</p>
    </Panel>
  )
}

type SeriesProps = { item: QuestItem; tagged: boolean; opened: boolean; onToggle: () => void }

/** A series' line, which opens to the entries of it the filters keep. */
function SeriesLines({ item, tagged, opened, onToggle }: SeriesProps) {
  const id = useId()
  return (
    <div className="border-border border-t">
      <button
        type="button"
        aria-expanded={opened}
        aria-controls={id}
        onClick={onToggle}
        className={cn(
          GRID,
          "w-full cursor-pointer rounded-[8px] px-2.5 py-2 text-left transition-colors duration-200 ease-[ease] hover:bg-default/60 motion-reduce:transition-none",
          item.status === "done" && "text-muted",
        )}
      >
        <ChevronRight
          aria-hidden
          className={cn("mg-fold-arrow size-3.5 text-muted", opened && "rotate-90")}
        />
        <span className="flex min-w-0 items-center gap-2.5 font-medium">
          {item.rows[0] && <ChapterIcon icon={item.rows[0].info.icon} />}
          {item.series}
          {tagged && <KindTag kind={item.kind} />}
        </span>
        <Cells item={item} />
      </button>
      <Fold open={opened} id={id}>
        {item.rows.map(row => (
          <QuestLine key={row.info.hangout ?? row.info.quests[0]} row={row} nested />
        ))}
      </Fold>
    </div>
  )
}

/** A choice's line, its quests always shown under it, one of which counts as all. */
function ChoiceLines({ item, tagged }: { item: QuestItem; tagged: boolean }) {
  return (
    <div className="border-border border-t">
      <div className={cn(GRID, "px-2.5 py-2", item.status === "done" && "text-muted")}>
        <Split aria-hidden className="size-3.5 text-muted" />
        <span className="min-w-0 font-medium">
          {t.choice}
          {tagged && <KindTag kind={item.kind} />}
        </span>
        <Cells item={item} />
      </div>
      {item.rows.map(row => (
        <QuestLine key={row.info.quests[0]} row={row} nested choice />
      ))}
    </div>
  )
}

type LineProps = { row: QuestRow; tagged?: boolean; nested?: boolean; choice?: boolean }

/**
 * An entry's line: its icon, act, title and the game's summary, cut to a line, whole in its tip;
 * in a choice, a quest not done once another is shows it was not chosen.
 */
function QuestLine({ row, tagged = false, nested = false, choice = false }: LineProps) {
  const { info } = row
  const passed = choice && row.chosen === "done" && row.status !== "done"
  return (
    <div
      className={cn(
        GRID,
        "border-border border-t px-2.5 py-1.5",
        (row.status === "done" || passed) && "text-muted",
      )}
    >
      <span />
      <span
        className={cn(
          "flex min-w-0 items-center gap-2.5",
          nested && "pl-4",
          choice && "ml-1 border-muted/50 border-l border-dashed pl-3",
        )}
      >
        <ChapterIcon icon={info.icon} />
        <span className="flex min-w-0 flex-col">
          <span className={cn(passed && "line-through")}>
            {info.act && <span className="mr-2 text-muted">{info.act}</span>}
            {info.title}
            {tagged && <KindTag kind={info.kind} />}
          </span>
          {info.desc && (
            <Tip content={info.desc} className="block truncate text-[12px] text-muted">
              {info.desc}
            </Tip>
          )}
        </span>
      </span>
      <Cells
        item={{
          key: "",
          kind: info.kind,
          rows: [row],
          city: info.city,
          status: row.status,
          done: row.done,
          total: info.kind === "hangout" || row.total > 1 ? row.total : 0,
        }}
        passed={passed}
      />
    </div>
  )
}

/** The game's quest menu icon of the entry's chapter, in the text color. */
function ChapterIcon({ icon }: { icon: string }) {
  return <GlyphIcon icon={icon} className="size-6 opacity-80" />
}

function KindTag({ kind }: { kind: QuestItem["kind"] }) {
  return <Tag className="ml-2 align-middle">{t.kinds[kind]}</Tag>
}

/** City, progress and status; no progress for an entry of one quest or a choice. */
function Cells({ item, passed = false }: { item: QuestItem; passed?: boolean }) {
  const { city, status, done, total } = item
  const hangout = item.kind === "hangout" && !item.series
  return (
    <>
      <span className="whitespace-nowrap">{cityName(city)}</span>
      <span className="whitespace-nowrap text-right tabular">
        {total > 0
          ? `${formatNumber(done)} / ${formatNumber(total)}`
          : hangout
            ? text.number.missing
            : ""}
      </span>
      <span
        className={cn(
          "whitespace-nowrap text-right",
          status && !passed ? STATUS_TONES[status] : "text-muted",
        )}
      >
        {passed ? t.notChosen : status ? t.status[status] : t.statusNotRead}
      </span>
    </>
  )
}
