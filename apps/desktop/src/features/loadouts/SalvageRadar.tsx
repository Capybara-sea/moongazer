// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { CardHeader } from "@/components/CardHeader"
import { Gear } from "@/components/loadouts/Gear"
import { pieceId } from "@/components/loadouts/labels"
import { SalvageTable } from "@/components/loadouts/SalvageTable"
import { Notice } from "@/components/Notice"
import { Pager } from "@/components/Pager"
import { Panel } from "@/components/Panel"
import type { Account } from "@/domain/account"
import { SLOTS } from "@/domain/good"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { usePages } from "@/lib/usePages"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { ratingLabel } from "./salvageCard"
import { useDiscard } from "./useDiscard"

const t = text.loadouts

export function SalvageRadar({ account }: { account: Account }) {
  const settings = useLoadoutStore(s => s.settings)
  const data = useMemo(
    () => ({
      settings,
      artifacts: account.artifacts,
      characters: account.characters.map(c => c.key),
      borrow: false,
    }),
    [settings, account],
  )
  const { report, summary, failed, incomplete } = useDiscard(data)
  const rows =
    report?.rows.flatMap((row, i) => {
      const piece = account.artifacts[i]
      return piece && row.state === "discard" && row.rating ? [{ piece, rating: row.rating }] : []
    }) ?? []
  const { page, pages, visible, setPage } = usePages(rows, 12, [report])
  if (incomplete || failed)
    return <Notice tone="warn" title={incomplete ? t.scrapUnknown : t.calcFailed} />
  return (
    <Panel>
      <CardHeader title={summary ? t.scrapCount(summary.count, summary.roster) : t.calculating}>
        {summary && (
          <span className="text-[13px] text-muted">
            {report ? t.scrapCheck(summary.reviewed) : t.scrapUpdating}
          </span>
        )}
      </CardHeader>
      {summary && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,470px),1fr))] gap-4 text-[13px]">
            <div className="max-h-[12.2em] overflow-y-auto overscroll-contain [&_thead]:sticky [&_thead]:top-0 [&_thead]:bg-surface">
              <SalvageTable
                title={t.scrapSet}
                rows={[...summary.bySet]
                  .sort(([, a], [, b]) => b.discard - a.discard || b.total - a.total)
                  .map(([key, counts]) => ({
                    id: key,
                    group: { name: lookup("artifactSets", key).name, ...counts },
                  }))}
              />
            </div>
            <SalvageTable
              title={t.scrapSlot}
              rows={SLOTS.map(slot => {
                const counts = summary.bySlot.get(slot)
                return {
                  id: slot,
                  group: {
                    name: t.farmSlots[slot],
                    total: 0,
                    discard: 0,
                    onSet: 0,
                    loose: 0,
                    ...counts,
                  },
                }
              })}
            />
          </div>
          <p className="text-[12px] text-muted">{t.scrapGroups}</p>
        </>
      )}
      <p className="text-[13px]">{t.scrapLimit}</p>
      <p className="text-[12px] leading-relaxed text-muted">{t.scrapHint}</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,330px),1fr))] gap-2">
        {visible.map(({ piece, rating }) => (
          <div
            className="flex flex-col gap-2 rounded-xl border border-border p-3"
            key={pieceId(piece, data.artifacts)}
          >
            <Gear piece={piece} />
            <p className="tabular text-[12px] text-(--accent-text)">{ratingLabel(rating)}</p>
          </div>
        ))}
      </div>
      <Pager page={page} pages={pages} onPage={setPage} />
    </Panel>
  )
}
