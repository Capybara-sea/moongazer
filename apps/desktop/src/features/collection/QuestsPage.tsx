// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { Bar } from "@/components/Bar"
import { ColumnHeader } from "@/components/ColumnHeader"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Panel } from "@/components/Panel"
import { RollingNumber } from "@/components/RollingNumber"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { Tag } from "@/components/Tag"
import { CITIES } from "@/domain/overviewData"
import {
  listedQuests,
  QUEST_KINDS,
  type QuestRow,
  type QuestStatus,
  type QuestView,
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
const SORT_VALUES: SortValues<QuestRow, QuestSortKey> = {
  name: r => r.info.title,
  city: r => r.info.city,
  progress: r => (r.total > 0 ? r.done / r.total : undefined),
  status: r => (r.status ? STATUSES.indexOf(r.status) : undefined),
}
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
  const rows = useMemo(
    () => sortRows(listedQuests(view, { kind, city, status, query }), sort, SORT_VALUES),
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
  return (
    <Panel className="p-2">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <ColumnHeader label={t.columns.name} sortBy={sortBy("name")} />
            <ColumnHeader
              label={t.columns.city}
              sortBy={sortBy("city")}
              filterBy={{ value: city, options: cities, onPick: store.setCity }}
            />
            <ColumnHeader
              label={t.columns.progress}
              end
              sortBy={{ ...sortBy("progress"), firstDesc: true }}
            />
            <ColumnHeader
              label={t.columns.status}
              end
              sortBy={sortBy("status")}
              filterBy={{
                value: status,
                options: statuses,
                onPick: value => store.setStatus(STATUSES.find(s => s === value) ?? "all"),
              }}
            />
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <QuestLine
              key={`${row.info.kind}-${row.info.hangout ?? row.info.quests[0]}`}
              row={row}
              tagged={kind === "all"}
            />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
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

function QuestLine({ row, tagged }: { row: QuestRow; tagged: boolean }) {
  const { info, status, done, total } = row
  return (
    <tr className={cn("border-border border-t", status === "done" && "text-muted")}>
      <td className="px-2.5 py-1.5">
        {info.act && <span className="mr-2 text-muted">{info.act}</span>}
        {info.title}
        {tagged && <Tag className="ml-2 align-middle">{t.kinds[info.kind]}</Tag>}
      </td>
      <td className="whitespace-nowrap px-2.5 py-1.5">{cityName(info.city)}</td>
      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular">
        {total > 1 || info.kind === "hangout"
          ? total > 0
            ? `${formatNumber(done)} / ${formatNumber(total)}`
            : text.number.missing
          : ""}
      </td>
      <td
        className={cn(
          "whitespace-nowrap px-2.5 py-1.5 text-right",
          status ? STATUS_TONES[status] : "text-muted",
        )}
      >
        {status ? t.status[status] : t.statusNotRead}
      </td>
    </tr>
  )
}
