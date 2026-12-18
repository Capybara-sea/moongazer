// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight, Split } from "lucide-react"
import { useId, useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { CheckboxField } from "@/components/CheckboxField"
import { ColumnHeader } from "@/components/ColumnHeader"
import { ClearFilters, EmptyLine, EmptyState } from "@/components/EmptyState"
import { FilterChip } from "@/components/FilterChip"
import { Fold } from "@/components/Fold"
import { Panel } from "@/components/Panel"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { CITIES } from "@/domain/overviewData"
import {
  listedQuests,
  QUEST_KINDS,
  type QuestCity,
  type QuestFilters,
  type QuestItem,
  type QuestStatus,
  type QuestView,
  questItems,
  questView,
} from "@/domain/quests"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { type SortValues, sortRows } from "@/lib/sortRows"
import { useBatches } from "@/lib/useBatches"
import { useAccountStore, useCurrentAccount } from "@/stores/accountStore"
import { type QuestSortKey, useQuestListStore } from "@/stores/questListStore"
import { AccountNotices, BackLink, ChipCount, PageHead } from "./parts"
import { Cells, ChapterIcon, GRID, KindTag, QuestLine } from "./QuestLine"

const t = text.questPage
/** The statuses to filter and sort by; a missed quest only shows under all, and sorts last. */
const STATUSES: QuestStatus[] = ["todo", "progress", "done"]
const SORT_VALUES: SortValues<QuestItem, QuestSortKey> = {
  name: i => i.series ?? i.rows[0]?.info.title,
  city: i => i.city,
  progress: i => (i.total > 0 ? i.done / i.total : undefined),
  status: i => (i.status && i.status !== "missed" ? STATUSES.indexOf(i.status) : undefined),
}

/** The filters the table and the shown count share. */
function useQuestFilters(): QuestFilters {
  return useQuestListStore(
    useShallow(({ kind, city, status, query, onlyChosen, onlyOwned, peekAll }) => ({
      kind,
      city,
      status,
      query,
      onlyChosen,
      onlyOwned,
      peekAll,
    })),
  )
}

/** The Archon Quests, story quests, world quests and hangouts, and which the account has done. */
export function QuestsPage() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? questView(account) : undefined), [account])
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <BackLink />
      <PageHead
        title={t.title}
        line={
          view && [
            t.summary(view.rows.length),
            ...(view.endings ? [t.endings(view.endings.claimed, view.endings.total)] : []),
          ]
        }
      />
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && <Toolbar view={view} />}
      {view && <Table view={view} />}
    </div>
  )
}

function Toolbar({ view }: { view: QuestView }) {
  const filters = useQuestFilters()
  const { kind, query, onlyChosen, onlyOwned, peekAll } = filters
  const { setKind, setQuery, setOnlyChosen, setOnlyOwned, setPeekAll } =
    useQuestListStore.getState()
  return (
    <div className="flex flex-col gap-3">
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
                {of && <ChipCount done={of.done} total={of.total} pressed={kind === k} />}
              </FilterChip>
            )
          })}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <SearchBox value={query} label={t.search} onChange={setQuery} />
          <ShownCount
            shown={listedQuests(view, filters).length}
            total={view.rows.length}
            format={t.shown}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <CheckboxField checked={onlyChosen} label={t.onlyChosen} onChange={setOnlyChosen} />
        <CheckboxField checked={onlyOwned} label={t.onlyOwned} onChange={setOnlyOwned} />
        <CheckboxField checked={peekAll} label={t.peekAll} onChange={setPeekAll} />
      </div>
    </div>
  )
}

function Table({ view }: { view: QuestView }) {
  const filters = useQuestFilters()
  const { kind, city, status, query } = filters
  const sort = useQuestListStore(s => s.sort)
  const open = useQuestListStore(s => s.open)
  const items = useMemo(
    () => sortRows(questItems(view, filters), sort, SORT_VALUES),
    [view, filters, sort],
  )
  const token = useAccountStore(s => s.shownAccount)
  const chosen = useAccountStore(s => s.shownSelected)
  const { visible, more, sentinel } = useBatches(items, [
    token,
    chosen,
    kind,
    city,
    status,
    query,
    filters.onlyChosen,
    filters.onlyOwned,
    filters.peekAll,
    sort,
  ])
  const store = useQuestListStore.getState()
  const sortBy = (key: QuestSortKey) => ({ key, sort, onSort: store.setSort })
  const cities: { value: QuestCity; label: string }[] = [
    ...CITIES.map(c => ({ value: c.id, label: c.name })),
    { value: "other", label: t.other },
  ]
  const searching = query.trim() !== ""
  return (
    <Panel className="gap-0 p-2 text-[13px]">
      <div className={GRID}>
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
          filterBy={{ picks: city, all: t.all, options: cities, onPick: store.setCity }}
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
            picks: status,
            all: t.all,
            options: STATUSES.map(value => ({ value, label: t.status[value] ?? value })),
            onPick: store.setStatus,
          }}
        />
      </div>
      {visible.map(item =>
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
      {more && <div ref={sentinel} aria-hidden />}
      {items.length === 0 && (
        <EmptyLine
          action={<ClearFilters onPress={store.reset} />}
          className="border-border border-t px-2.5"
        >
          {t.noMatch}
        </EmptyLine>
      )}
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
          "w-full cursor-pointer rounded-[8px] py-2 text-left transition-colors duration-200 ease-[ease] hover:bg-default/60 motion-reduce:transition-none",
          (item.status === "done" || item.status === "missed") && "text-muted",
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
      <div className={cn(GRID, "py-2", item.status === "done" && "text-muted")}>
        <Split aria-hidden className="size-3.5 text-muted" />
        <span className="flex min-w-0 items-center gap-2.5 font-medium">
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
