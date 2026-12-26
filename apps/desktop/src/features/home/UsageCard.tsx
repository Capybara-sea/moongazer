// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Info } from "lucide-react"
import { CardHeader } from "@/components/CardHeader"
import { EmptyLine } from "@/components/EmptyState"
import { Panel } from "@/components/Panel"
import { Tip } from "@/components/Tip"
import type { Zone } from "@/domain/gameTime"
import { usage } from "@/domain/usage"
import { text } from "@/i18n"
import type { Snapshot } from "@/lib/backend"
import { formatDate, formatDuration } from "@/lib/format"

const h = text.home.usage
const SPANS = ["today", "week", "month", "total"] as const

type Props = { snapshots: readonly Snapshot[]; now: number; zone: Zone }

/** Time played today, this week, this month and in all, as auto sync saw the account's logins. */
export function UsageCard({ snapshots, now, zone }: Props) {
  const played = usage(snapshots, now, zone)
  return (
    <Panel aria-label={h.title} className="@container min-w-0">
      <CardHeader
        title={h.title}
        lead={
          <Tip content={h.note} className="-ml-1.5 flex text-muted">
            <Info aria-hidden size={14} />
            <span className="sr-only">{h.note}</span>
          </Tip>
        }
      />
      {played.since === undefined ? (
        <EmptyLine className="px-0">{h.none}</EmptyLine>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 @[520px]:grid-cols-4">
            {SPANS.map(span => (
              <div key={span} className="flex min-w-0 flex-col">
                <dt className="text-[12px] text-muted">{h.spans[span]}</dt>
                <dd className="tabular truncate font-semibold text-[16px]">
                  {formatDuration(played[span])}
                </dd>
              </div>
            ))}
          </dl>
          <p className="tabular text-[12px] text-muted">
            {h.logins(played.logins, formatDate(played.since))}
          </p>
        </>
      )}
    </Panel>
  )
}
