// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ArrowRight } from "lucide-react"
import { gradeTone } from "@/components/gradeTone"
import { ScoreChange } from "@/components/ScoreChange"
import { gradeOf } from "@/domain/artifactMark"
import { BY_WEIGHTS } from "@/domain/gear"
import type { Reading } from "@/domain/gearJudge"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { entryName } from "./names"

const t = text.gear.team
/** What is left out of a percentage that rounds to nothing. */
const SOME_PERCENT = 0.05
const percent = (value: number) => `${value.toFixed(1)}%`

/** How much more the character does; first the Energy Recharge, where it was short and grows. */
export function Change({ now, next }: { now: Reading; next: Reading }) {
  const more = now.value > 0 ? (next.value / now.value - 1) * 100 : undefined
  const closer = next.short < now.short - SOME_PERCENT
  const main = "font-semibold text-[16px]"
  return (
    <>
      {closer && (
        <span className={cn("tabular", main)}>
          {t.recharge} {Math.floor(now.recharge)}% → {Math.floor(next.recharge)}%
        </span>
      )}
      {more !== undefined && next.kind !== BY_WEIGHTS && (
        <span
          className={cn(
            "tabular",
            closer ? "text-[13px]" : main,
            more >= SOME_PERCENT ? "text-(--ok)" : "text-muted",
          )}
        >
          {t.kinds[next.kind]}{" "}
          {Math.abs(more) < SOME_PERCENT
            ? "0.0%"
            : `${more > 0 ? "+" : "\u2212"}${percent(Math.abs(more))}`}
        </span>
      )}
    </>
  )
}

/** The artifact scores now and with the pieces suggested; `main` where they are what counts. */
export function Scores({ now, best, main }: { now: number; best?: number; main: boolean }) {
  const grade = gradeOf((best ?? now) / 5)
  return (
    <span className="flex items-baseline gap-1.5 text-[13px] text-muted">
      <span className="tabular">{now.toFixed(1)}</span>
      {best !== undefined && (
        <>
          <ArrowRight aria-hidden className="size-3.5 flex-none self-center" />
          <span className={cn("tabular", main && "font-semibold text-[16px] text-foreground")}>
            {best.toFixed(1)}
          </span>
        </>
      )}
      <span className={cn("font-semibold text-[12px]", gradeTone(grade))}>{grade}</span>
      {best !== undefined && main && <ScoreChange by={best - now} />}
    </span>
  )
}

/**
 * What the pieces were compared by, whose name the row may cut short, and the panel with those worn
 * and suggested: what the number rests on the most.
 */
export function PanelLine({
  now,
  next,
  erFloor,
}: {
  now: Reading
  next: Reading
  erFloor?: number
}) {
  const parts = [
    ...(next.critRate === undefined
      ? []
      : [
          { name: t.critRate, now: now.critRate ?? 0, next: next.critRate },
          { name: t.critDamage, now: now.critDamage, next: next.critDamage },
        ]),
    { name: t.recharge, now: now.recharge, next: next.recharge },
  ]
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted">{text.gear.builds.entry}</span>
          <span>{entryName(next.title ?? BY_WEIGHTS)}</span>
        </span>
        {parts.map(part => (
          <span key={part.name} className="flex items-baseline gap-1.5">
            <span className="text-muted">{part.name}</span>
            <span className="tabular">
              {percent(part.now)}
              {Math.abs(part.next - part.now) >= SOME_PERCENT && ` → ${percent(part.next)}`}
            </span>
            {part.name === t.recharge && erFloor !== undefined && next.short > 0 && (
              <span className="tabular text-(--warn)">{t.belowFloor(erFloor)}</span>
            )}
            {part.name === t.critRate && next.overflow >= 0.5 && (
              <span className="tabular text-(--warn)">
                {t.overflow(`${Math.round(next.overflow)}%`)}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
