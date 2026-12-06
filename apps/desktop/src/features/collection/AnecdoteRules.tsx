// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { CircleHelp } from "lucide-react"
import { ANECDOTE_RULES, ANECDOTE_TOTALS, anecdoteName } from "@/domain/anecdotes"
import { text } from "@/i18n"
import { InfoPopover } from "./parts"

const t = text.anecdotePage

/** How anecdotes refresh and why there are more seals than anecdotes. */
export function AnecdoteRules() {
  const { daily, lauma } = ANECDOTE_RULES
  const { withLauma, withoutLauma } = ANECDOTE_TOTALS
  return (
    <InfoPopover
      label={t.rulesTitle}
      triggerClassName="btn-own-bg h-[26px] min-w-0 gap-1.5 rounded-full border border-border px-2.5 font-normal text-[12px] text-foreground"
      trigger={
        <>
          <CircleHelp size={13} aria-hidden className="text-(--accent-text)" />
          {t.rulesButton}
        </>
      }
    >
      <b>{t.rulesTitle}</b>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        <li>{t.rulesHidden}</li>
        <li>{t.rulesDaily}</li>
        <li>{t.rulesQuests}</li>
        <li>
          {t.rulesTotals(
            withLauma.entries,
            withLauma.seals,
            withoutLauma.entries,
            withoutLauma.seals,
          )}
        </li>
        <li>
          {t.rulesExtra(
            anecdoteName(daily.id),
            anecdoteName(daily.last),
            daily.total,
            anecdoteName(lauma.choice),
            anecdoteName(lauma.farewell),
            1 + lauma.seals,
            lauma.days,
          )}
        </li>
      </ol>
      <span className="text-muted">{t.rulesSource}</span>
    </InfoPopover>
  )
}
