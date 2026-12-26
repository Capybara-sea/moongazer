// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ScanLine } from "lucide-react"
import { text } from "@/i18n"
import type { OverlayCard, SalvageGroup } from "@/lib/backend/enhancement"
import { cn } from "@/lib/cn"

const t = text.loadouts
type Row = { id: string; label?: string; group?: SalvageGroup }

export function SalvageTable({ rows, title }: { rows: Row[]; title: string }) {
  return (
    <table className="tabular w-full table-fixed whitespace-nowrap text-right leading-tight">
      <thead className="text-[0.91em] text-muted">
        <tr className="*:h-[1.8em] *:font-medium">
          <th scope="col" className="w-[31%] pl-[0.55em] text-left">
            {title}
          </th>
          <th scope="col" className="w-[10%]">
            {t.scrapTotal}
          </th>
          <th scope="col" className="w-[17%] text-(--warn)">
            {t.scrapCandidates}
          </th>
          <th scope="col" className="w-[14%]">
            {t.scrapOnSet}
          </th>
          <th scope="col" className="w-[17%]">
            {t.scrapOffSet}
          </th>
          <th scope="col" className="pr-[0.55em]">
            {t.scrapOther}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, label, group }) => (
          <tr key={id} className="border-separator border-t odd:bg-surface-secondary *:h-[1.96em]">
            <th scope="row" className="pl-[0.55em] text-left font-medium">
              <div className="flex items-center gap-[0.65em]">
                {label && <span className="shrink-0 text-[0.9em] text-muted">{label}</span>}
                <span className="truncate" title={group?.name}>
                  {group?.name ?? "—"}
                </span>
              </div>
            </th>
            <td className="font-semibold">{group?.total ?? "—"}</td>
            <td className="font-semibold text-(--warn)">
              <span className="text-[1.22em]">{group?.discard ?? "—"}</span>
            </td>
            <td className="font-semibold text-(--ok)">{group?.onSet ?? "—"}</td>
            <td className="font-medium text-(--accent-text)">{group?.loose ?? "—"}</td>
            <td className="pr-[0.55em] text-muted">
              {group ? group.total - group.discard - group.onSet - group.loose : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function SalvagePanel({ card, inGame }: { card: OverlayCard; inGame: boolean }) {
  return (
    <section className="pointer-events-none w-full select-none [container-type:inline-size]">
      <div
        className={cn(
          "glass tabular flex flex-col gap-[0.24em] rounded-[1.55cqw] border border-border bg-overlay px-[1.9cqw] py-[0.85cqw] leading-tight shadow-(--pop-shadow)",
          inGame ? "text-[1.92cqw]" : "text-[2.84cqw]",
        )}
      >
        <div className="flex h-[1.8em] items-center gap-[0.65em] whitespace-nowrap">
          <strong className="flex items-center gap-[0.35em] text-[1.13em] text-(--accent-text)">
            <ScanLine className="size-[1.08em]" />
            {card.scope}
          </strong>
          <span className="truncate">{card.title}</span>
          <span
            className={cn(
              "ml-auto shrink-0 rounded-full px-[0.7em] py-[0.15em] text-[0.9em] font-medium",
              card.live ? "bg-(--success-soft) text-(--ok)" : "bg-(--warning-soft) text-(--warn)",
            )}
          >
            {card.live ? t.overlayLive : t.overlaySnapshot}
          </span>
        </div>
        <SalvageTable
          title={t.scrapScope}
          rows={[
            { id: "set", label: t.scrapSet, group: card.salvage?.set },
            { id: "slot", label: t.scrapSlot, group: card.salvage?.slot },
          ]}
        />
        <div className="flex h-[2em] items-center gap-[0.7em] overflow-hidden whitespace-nowrap border-separator border-t">
          <strong
            className={cn(
              "shrink-0 text-[1.1em]",
              card.headline === t.scrapDiscard && "text-(--warn)",
              card.headline === t.scrapKeep && "text-(--ok)",
            )}
          >
            {card.headline}
          </strong>
          <span className="truncate">{card.main || card.note}</span>
          <span className="truncate text-[0.9em] text-muted">{card.stats.join(" · ")}</span>
        </div>
        <footer
          className={cn(
            "flex h-[2em] items-center gap-[0.75em] text-[0.92em]",
            inGame && "pr-[max(12cqw,78px)]",
          )}
        >
          {card.reference && (
            <span className="truncate font-medium text-(--accent-text)">{card.reference}</span>
          )}
          <span className="truncate text-muted">{card.main ? card.note : t.scrapOtherHint}</span>
        </footer>
      </div>
    </section>
  )
}
