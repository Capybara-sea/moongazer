// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ChevronRight } from "lucide-react"
import { useId, useState } from "react"
import { Fold } from "@/components/Fold"
import { GlyphIcon } from "@/components/GlyphIcon"
import { Tag } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import { CITIES } from "@/domain/overviewData"
import {
  foundInParts,
  notChosen,
  type QuestItem,
  type QuestRow,
  type QuestStatus,
  summaryKnown,
} from "@/domain/quests"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useQuestListStore } from "@/stores/questListStore"
import { GuideSearch } from "./GuideSearch"
import { PeekButton } from "./PeekButton"
import { QuestParts } from "./QuestParts"
import { AchievementsTag, NeedsTags } from "./QuestTags"

const t = text.questPage
/** Arrow, name, city, progress and status. */
export const GRID = "grid grid-cols-[14px_minmax(0,1fr)_96px_72px_96px] items-center gap-x-3 px-3"
export const STATUS_TONES: Record<QuestStatus, string> = {
  done: "text-(--ok)",
  progress: "text-(--warn)",
  todo: "text-muted",
  missed: "text-muted",
}
const cityName = (id: number | undefined) =>
  CITIES.find(city => city.id === id)?.name ?? text.number.missing

type LineProps = { row: QuestRow; tagged?: boolean; nested?: boolean; choice?: boolean }

/**
 * An entry's line: its icon, act, title and the game's summary, cut to a line, whole in its tip,
 * and behind a button until the entry is under way or every summary is shown; in a choice, a
 * quest not done once another is shows it was not chosen. One of several main quests opens to
 * them, by itself while a search finds it only by theirs.
 */
export function QuestLine({ row, tagged = false, nested = false, choice = false }: LineProps) {
  const [peek, setPeek] = useState(false)
  const id = useId()
  const { info, parts } = row
  const name = [info.act, info.title].filter(Boolean).join(" ")
  const key = `parts-${info.quests[0]}`
  const query = useQuestListStore(s => (parts ? s.query : ""))
  const opened = useQuestListStore(s => s.open.has(key)) || foundInParts(row, query)
  const peekAll = useQuestListStore(s => s.peekAll)
  const known = summaryKnown(row) || peekAll
  const passed = choice && notChosen(row)
  // Nothing left to do for it.
  const settled = row.status === "done" || row.status === "missed" || passed
  // The button's area is the whole line, under the line's other controls.
  const arrow = parts && (
    <button
      type="button"
      aria-expanded={opened}
      aria-controls={id}
      aria-label={t.parts(info.title)}
      onClick={() => useQuestListStore.getState().toggle(key)}
      className={cn(
        "cursor-pointer outline-none after:absolute after:inset-0 after:rounded-[8px] focus-visible:after:outline-2 focus-visible:after:outline-(--focus) focus-visible:after:-outline-offset-2",
        nested && "-mr-2 w-4 flex-none",
      )}
    >
      <ChevronRight
        aria-hidden
        className={cn("mg-fold-arrow size-3.5 text-muted", opened && "rotate-90")}
      />
    </button>
  )
  return (
    <div className="border-border border-t">
      <div
        className={cn(
          GRID,
          "py-1.5",
          parts &&
            "relative rounded-[8px] transition-colors duration-200 ease-[ease] hover:bg-default/60 motion-reduce:transition-none",
          settled && "text-muted",
        )}
      >
        {nested || !arrow ? <span /> : arrow}
        <span
          className={cn(
            "flex min-w-0 items-center gap-2",
            nested && !arrow && "pl-4",
            choice && "ml-1 border-muted/50 border-l border-dashed pl-3",
          )}
        >
          {nested && arrow}
          <ChapterIcon icon={info.icon} />
          <span className="flex min-w-0 flex-col">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="min-w-0">
                <span className={cn(passed && "line-through")}>
                  {info.act && <span className="mr-2 text-muted">{info.act}</span>}
                  {info.title}
                </span>
                {/* After the title's last word when it takes two lines. */}
                <GuideSearch
                  kind="quest"
                  title={info.title}
                  keyword={name}
                  className="-my-1 ml-1 align-middle"
                />
              </span>
              {tagged && <KindTag kind={info.kind} />}
              {info.needs && (
                <NeedsTags
                  needs={info.needs}
                  missing={row.needsMet === false && !settled}
                  missed={row.status === "missed"}
                />
              )}
              {row.achievements && (
                <AchievementsTag title={info.title} achievements={row.achievements} />
              )}
            </span>
            {info.desc && (
              <span className="flex gap-2 text-[12px]">
                {(known || peek) && (
                  <Tip content={info.desc} className="relative min-w-0 truncate text-muted">
                    {info.desc}
                  </Tip>
                )}
                {!known && (
                  <PeekButton
                    shown={peek}
                    name={name}
                    onToggle={() => setPeek(!peek)}
                    className="relative flex-none"
                  />
                )}
              </span>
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
      {parts && (
        <Fold open={opened} id={id}>
          <QuestParts parts={parts} title={info.title} query={query} nested={nested} />
        </Fold>
      )}
    </div>
  )
}

/** The game's quest menu icon of the entry's chapter, in the text color. */
export function ChapterIcon({ icon }: { icon: string }) {
  return <GlyphIcon icon={icon} className="size-6 opacity-80" />
}

export function KindTag({ kind }: { kind: QuestItem["kind"] }) {
  return <Tag>{t.kinds[kind]}</Tag>
}

/** City, progress and status; no progress for an entry of one quest or a choice. */
export function Cells({ item, passed = false }: { item: QuestItem; passed?: boolean }) {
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
