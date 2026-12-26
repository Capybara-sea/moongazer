// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { TrendingUp } from "lucide-react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone, RarityChip } from "@/components/RarityChip"
import { SLOTS } from "@/domain/good"
import { text } from "@/i18n"
import type { EquippedSlot, FarmingDisplay } from "@/lib/backend/enhancement"
import { cn } from "@/lib/cn"

const t = text.loadouts

type Props = {
  slots: EquippedSlot[]
  farming?: FarmingDisplay
  inGame: boolean
}

export function EnhancementEquipment({ slots, farming, inGame }: Props) {
  const leaders = SLOTS.filter((_, i) => slots[i]?.highest)
  const peak = slots.find(row => row.highest)
  const icon = inGame ? "size-[10.4cqw] rounded-[2cqw]" : "size-[8cqw] rounded-[1.5cqw]"
  return (
    <div className="flex flex-col">
      <div className="mb-[2.4cqw] flex min-h-[7.2cqw] items-center justify-between gap-[1.4cqw]">
        {peak ? (
          <div className="flex min-w-0 items-center gap-[1.3cqw] text-(--ok)">
            <TrendingUp className="size-[5cqw] shrink-0" />
            <span className="shrink-0 font-semibold text-[3.7cqw]">{t.overlayPeak}</span>
            <strong className="truncate font-semibold text-[4.55cqw]">
              {leaders.map(slot => t.farmSlots[slot]).join(" · ")}
            </strong>
            <strong className="shrink-0 font-semibold text-[6cqw]">{peak.gain}</strong>
          </div>
        ) : (
          <span className="text-muted">{t.allSlots}</span>
        )}
        {farming && (
          <span className="shrink-0 text-[3.5cqw] text-muted">
            {t.farmTotal} <strong className="font-semibold text-foreground">{farming.total}</strong>
          </span>
        )}
      </div>
      <table className="w-full flex-1 table-fixed text-right">
        <thead className="text-right text-[3.4cqw] text-muted">
          <tr className="*:pb-[1.55cqw] *:font-normal">
            <th className="pl-[1.5cqw] text-left">{t.overlayEquipped}</th>
            <th className="w-[12%]">{t.overlayScore}</th>
            <th className="w-[23%]">{t.farmLabel}</th>
            <th className="w-[23%] pr-[1cqw]">{t.overlayPotential}</th>
          </tr>
        </thead>
        <tbody>
          {SLOTS.map((slot, i) => {
            const item = slots[i]
            if (!item) return null
            const name = t.farmSlots[slot]
            return (
              <tr
                key={slot}
                aria-current={item.active || undefined}
                className={cn("border-separator border-t", item.active && "bg-(--accent-soft)")}
              >
                <th
                  scope="row"
                  className={cn(
                    "pl-[1.85cqw] text-left font-normal",
                    inGame ? "py-[1.85cqw]" : "py-[1cqw]",
                    item.active && "shadow-[inset_0.9cqw_0_var(--accent)]",
                  )}
                >
                  <div className="flex items-center gap-[1.4cqw]">
                    {item.rarity ? (
                      <GameIcon
                        icon={item.icon}
                        label={item.name}
                        className={cn(icon, iconTone(item.rarity))}
                      />
                    ) : (
                      <span className={cn(icon, "shrink-0 border border-border border-dashed")} />
                    )}
                    <div className="flex min-w-0 flex-col gap-[0.7cqw]">
                      <div className="flex items-center gap-[0.8cqw] whitespace-nowrap">
                        <span
                          className={cn("font-semibold", item.active && "text-(--accent-text)")}
                        >
                          {name}
                        </span>
                        <span className="text-[3.45cqw] text-muted">{item.level}</span>
                        {item.rarity > 0 && (
                          <RarityChip
                            rarity={item.rarity}
                            className="rounded-[1cqw] px-[0.6cqw] py-0 text-[2.8cqw]"
                          />
                        )}
                      </div>
                      <div className="truncate text-[3.5cqw] text-muted">{item.name}</div>
                    </div>
                  </div>
                </th>
                <td
                  className={cn(
                    "font-semibold text-[4.9cqw]",
                    item.active && "text-(--accent-text)",
                  )}
                >
                  {item.score}
                </td>
                <td className="text-[3.85cqw]">{farming?.slots[i] ?? "—"}</td>
                <td
                  className={cn(
                    "pr-[1cqw] font-medium text-[4cqw]",
                    item.highest && "font-semibold text-[4.7cqw] text-(--ok)",
                  )}
                >
                  <span className="inline-flex items-center gap-[1cqw]">
                    {item.highest && (
                      <TrendingUp aria-label={t.overlayPeak} className="size-[3.5cqw]" />
                    )}
                    {item.gain}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
