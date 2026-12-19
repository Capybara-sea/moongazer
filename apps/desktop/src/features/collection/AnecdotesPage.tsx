// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronDown, CircleHelp } from "lucide-react"
import { useMemo } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { EmptyState } from "@/components/EmptyState"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Notice } from "@/components/Notice"
import { SearchBox } from "@/components/SearchBox"
import { ShownCount } from "@/components/ShownCount"
import { StatTile } from "@/components/StatTile"
import {
  ANECDOTE_AREAS,
  ANECDOTE_REWARD,
  ANECDOTE_RULES,
  ANECDOTE_TOTALS,
  type AnecdoteView,
  anecdoteName,
  anecdoteView,
  hasAnecdoteIn,
  PER_DAY,
  visibleRows,
} from "@/domain/anecdotes"
import { text } from "@/i18n"
import { formatMonthDay, formatTime } from "@/lib/format"
import { useCurrentAccount } from "@/stores/accountStore"
import { useAnecdoteListStore } from "@/stores/anecdoteListStore"
import { AnecdoteBody } from "./AnecdoteBody"
import { AnecdoteRules } from "./AnecdoteRules"
import { AccountNotices, InfoPopover, PageHead, progressText } from "./parts"

const t = text.anecdotePage
/** The area select's value for every area. */
const ALL = "all"

/**
 * The anecdotes by character: what is recorded, the seals, how many days the
 * rest take at least, and what each one left says to look for. Header, notices,
 * toolbar and body are the page root's children, so they rise in one after
 * another. Where the characters and the anecdotes sit side by side, the page
 * fills the window and they scroll each on its own, as the achievements do.
 */
export function AnecdotesPage() {
  const { account } = useCurrentAccount()
  const view = useMemo(() => (account ? anecdoteView(account) : undefined), [account])
  const lastWish = account?.anecdotes?.lastWish
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6 min-[1060px]:h-full">
      <PageHead
        back
        title={t.title}
        extra={
          <>
            {view && <LaumaChip hasLauma={view.hasLauma} />}
            <AnecdoteRules />
          </>
        }
        line={
          view && [
            t.summary(view.total, view.hidden),
            ...(lastWish
              ? [t.lastWish(`${formatMonthDay(lastWish)} ${formatTime(lastWish)}`)]
              : []),
          ]
        }
      >
        {view && <Stats view={view} />}
      </PageHead>
      <AccountNotices />
      {account && !view && <EmptyState>{t.notRead}</EmptyState>}
      {view && view.newer > 0 && <Notice title={text.collection.newer(view.newer)} />}
      {view?.seals.reward?.full && (
        <Notice tone="warn" title={t.full(view.seals.reward.target, ANECDOTE_REWARD.primogems)} />
      )}
      {view && <Toolbar view={view} />}
      {view && <AnecdoteBody view={view} />}
    </div>
  )
}

function Toolbar({ view }: { view: AnecdoteView }) {
  const onlyTodo = useAnecdoteListStore(s => s.onlyTodo)
  const onlyHidden = useAnecdoteListStore(s => s.onlyHidden)
  const area = useAnecdoteListStore(s => s.area)
  const character = useAnecdoteListStore(s => s.character)
  const query = useAnecdoteListStore(s => s.query)
  const { setOnlyTodo, setOnlyHidden, setQuery } = useAnecdoteListStore.getState()
  const shown = useMemo(
    () =>
      visibleRows(view.rows, { onlyTodo, onlyHidden, area, character, query }).filter(
        r => r.status !== "absent",
      ).length,
    [view, onlyTodo, onlyHidden, area, character, query],
  )
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <SearchBox value={query} label={t.search} onChange={setQuery} />
      <Areas view={view} />
      <CheckboxField checked={onlyTodo} label={t.onlyTodo} onChange={setOnlyTodo} />
      <CheckboxField checked={onlyHidden} label={t.onlyHidden} onChange={setOnlyHidden} />
      <ShownCount shown={shown} total={view.total} format={t.shown} />
    </div>
  )
}

/** Whether the account has Lauma, which changes two of Aino's; opens what the difference is. */
function LaumaChip({ hasLauma }: { hasLauma: boolean }) {
  const { lauma } = ANECDOTE_RULES
  const choice = anecdoteName(lauma.choice)
  const farewell = anecdoteName(lauma.farewell)
  const chip = hasLauma ? t.laumaChip.yes : t.laumaChip.no
  return (
    <InfoPopover
      pill
      label={t.laumaLabel(chip)}
      triggerClassName={hasLauma ? "before:border-(--ok)" : "before:border-(--warn)"}
      trigger={
        <>
          {chip}
          <ChevronDown aria-hidden />
        </>
      }
    >
      <b>{t.laumaTitle}</b>
      <span>{t.laumaAuto}</span>
      <span>{t.laumaWith(ANECDOTE_TOTALS.withLauma.entries, choice, farewell, lauma.seals)}</span>
      <span>
        {t.laumaWithout(ANECDOTE_TOTALS.withoutLauma.entries, choice, farewell, lauma.days)}
      </span>
      <span className="text-muted">
        {t.laumaSeals(ANECDOTE_TOTALS.withLauma.seals, ANECDOTE_TOTALS.withoutLauma.seals)}
      </span>
    </InfoPopover>
  )
}

/** The recorded, the seals and the fastest estimate; what each comes from shows on hover. */
function Stats({ view }: { view: AnecdoteView }) {
  const { seals, fastest } = view
  const reward = seals.reward
  return (
    <>
      <StatTile
        label={t.done}
        value={view.recorded}
        of={view.total}
        bar={view.total > 0 ? view.recorded / view.total : 0}
        tip={t.doneLine(view.waiting, view.unmet)}
      />
      <StatTile
        label={reward?.full ? <span className="text-(--warn)">{t.seals}</span> : t.seals}
        value={seals.earned ?? text.number.missing}
        of={seals.total}
        bar={seals.earned !== undefined && seals.total > 0 ? seals.earned / seals.total : 0}
        gold
        tip={
          reward
            ? reward.full
              ? t.sealsFull(reward.progress, reward.target)
              : t.sealsLine(reward.progress, reward.target, ANECDOTE_REWARD.primogems)
            : t.sealsNotRead
        }
      />
      <StatTile
        label={
          <span className="flex items-center gap-1">
            {t.fastest}
            <HowPopover view={view} />
          </span>
        }
        value={fastest.days > 0 ? t.fastestValue(fastest.days) : t.fastestDone}
        tip={t.fastestLine(fastest.hidden, fastest.normal)}
      />
    </>
  )
}

/** How the totals, the seals and the fastest estimate are worked out, from the rules and counts. */
function HowPopover({ view }: { view: AnecdoteView }) {
  const { daily, lauma } = ANECDOTE_RULES
  const { fastest } = view
  const chain = fastest.chain && t.chain(fastest.chain.ids.map(anecdoteName))
  const name = (id: number) => anecdoteName(id)
  return (
    <InfoPopover
      label={t.howTitle}
      triggerClassName="size-5 min-w-0 rounded-full p-0 text-(--accent-text)"
      trigger={<CircleHelp size={14} aria-hidden />}
    >
      <b>{t.howTitle}</b>
      <span>
        {t.howTotal(
          ANECDOTE_TOTALS.withLauma.entries,
          ANECDOTE_TOTALS.hidden,
          ANECDOTE_TOTALS.withoutLauma.entries,
          name(lauma.farewell),
          view.hasLauma,
        )}
      </span>
      <span>
        {t.howSeals(
          name(daily.id),
          name(daily.last),
          daily.total,
          name(lauma.choice),
          name(lauma.farewell),
          lauma.seals,
          lauma.days,
          ANECDOTE_TOTALS.withLauma.seals,
          ANECDOTE_TOTALS.withoutLauma.seals,
          ANECDOTE_REWARD.seals,
          ANECDOTE_REWARD.primogems,
        )}
      </span>
      <span>
        {t.howFastest(
          fastest.hidden,
          fastest.normal,
          PER_DAY,
          Math.ceil(fastest.normal / PER_DAY),
          chain,
          fastest.chain?.days ?? 0,
          fastest.days,
        )}
      </span>
      <span className="text-muted">{t.howNote}</span>
    </InfoPopover>
  )
}

/**
 * The area select, each area with its recorded and total. Picking one lets go of a character who
 * has no anecdote there.
 */
function Areas({ view }: { view: AnecdoteView }) {
  const area = useAnecdoteListStore(s => s.area)
  const character = useAnecdoteListStore(s => s.character)
  const { setArea, setCharacter } = useAnecdoteListStore.getState()
  const pick = (value: string) => {
    const id = ANECDOTE_AREAS.find(a => String(a.id) === value)?.id ?? null
    setArea(id)
    if (id !== null && character !== null && !hasAnecdoteIn(view.rows, character, id)) {
      setCharacter(null)
    }
  }
  const counted = view.rows.filter(r => r.status !== "absent")
  const options = [
    { value: ALL, label: t.allAreas },
    ...ANECDOTE_AREAS.map(({ id, name }) => {
      const rows = counted.filter(r => r.info.area === id)
      return {
        value: String(id),
        label: name,
        hint: progressText(rows.filter(r => r.recorded).length, rows.length),
      }
    }),
  ]
  return (
    <LabeledSelect
      label={t.areas}
      value={area === null ? ALL : String(area)}
      options={options}
      onChange={pick}
    />
  )
}
