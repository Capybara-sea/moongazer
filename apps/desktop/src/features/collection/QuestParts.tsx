// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Circle, CircleCheck, CircleDot } from "lucide-react"
import type { QuestPart } from "@/domain/quests"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { GuideSearch } from "./GuideSearch"

const t = text.questPage
const MARKS = {
  done: { Icon: CircleCheck, tone: "text-(--ok)" },
  progress: { Icon: CircleDot, tone: "text-(--warn)" },
  todo: { Icon: Circle, tone: "text-(--accent-text)" },
}

type Props = {
  parts: QuestPart[]
  /** The entry's title. */
  title: string
  query: string
  nested?: boolean
}

/** An entry's main quests, those left to do standing out, and where a search finds one's name. */
export function QuestParts({ parts, title, query, nested = false }: Props) {
  return (
    <ul className="pb-2 text-[12px]">
      {parts.map(part => {
        const { Icon, tone } = MARKS[part.status]
        return (
          <li
            key={part.id}
            className={cn(
              // The line's own columns, the first two as one.
              "grid grid-cols-[minmax(0,1fr)_96px] items-center gap-x-3 py-0.5 pr-3",
              nested ? "pl-[52px]" : "pl-9",
              part.status === "done" && "text-muted",
            )}
          >
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span aria-hidden className="flex w-6 flex-none justify-center">
                <Icon className={cn("size-3.5", tone)} />
              </span>
              <span className={cn("min-w-0", part.status !== "done" && "font-normal")}>
                <Found name={part.name} query={query} />
              </span>
              {part.status !== "done" && (
                <GuideSearch
                  kind="quest"
                  title={part.name}
                  keyword={part.name === title ? title : `${title} ${part.name}`}
                />
              )}
            </span>
            <span className={cn("whitespace-nowrap text-right", tone)}>
              {t.status[part.status]}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** A name with what the search finds of it marked. */
function Found({ name, query }: { name: string; query: string }) {
  const q = query.trim().toLowerCase()
  const at = q === "" ? -1 : name.toLowerCase().indexOf(q)
  if (at === -1) return name
  return (
    <>
      {name.slice(0, at)}
      <mark className="rounded-[3px] bg-(--accent-soft) text-(--accent-text)">
        {name.slice(at, at + q.length)}
      </mark>
      {name.slice(at + q.length)}
    </>
  )
}
