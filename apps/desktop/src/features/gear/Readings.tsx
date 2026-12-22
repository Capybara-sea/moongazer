// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ArrowRight } from "lucide-react"
import { gradeTone } from "@/components/gradeTone"
import { ScoreChange } from "@/components/ScoreChange"
import { Tag } from "@/components/Tag"
import { gradeOf } from "@/domain/artifactMark"
import { BY_WEIGHTS, LIMIT_STATS, type Limit, type LimitStat, type Limits } from "@/domain/gear"
import type { Reading } from "@/domain/gearJudge"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { WINDOWS } from "@/lib/platform"
import { amountText, entryName, isPercent, limitShort } from "./names"

const t = text.gear.team
/** What is left out of a percentage that rounds to nothing. */
const SOME_PERCENT = 0.05
const percent = (value: number) => `${value.toFixed(1)}%`
const isBelow = (value: number, min: Limit["min"]) => !!min && value < min - 1e-6
const isAbove = (value: number, max: Limit["max"]) => max !== undefined && value > max + 1e-6
/** Without decimals, and never as if it were inside a range it is outside of. */
export function whole(stat: LimitStat, value: number, { min, max }: Limit = {}) {
  const near = isPercent(stat) ? Math.floor(value + 1e-6) : Math.round(value)
  if (min && isBelow(value, min)) return amountText(stat, Math.min(near, min - 1))
  if (max && isAbove(value, max)) return amountText(stat, Math.max(near, max + 1))
  return amountText(stat, near)
}
const panelText = (stat: LimitStat, value: number) =>
  isPercent(stat) ? percent(value) : amountText(stat, value)

type ReadingsProps = {
  now: Reading
  next: Reading
  /** The ranges asked for, the default's least Energy Recharge among them. */
  limits: Limits
  characterKey: string
}

/** How much more the character does; first the stat furthest outside its range, coming closer. */
export function Change({ now, next, limits, characterKey }: ReadingsProps) {
  const more = now.value > 0 ? (next.value / now.value - 1) * 100 : undefined
  const stat = now.furthest
  const limit = stat && limits[stat]
  const change = stat ? next.stats[stat] - now.stats[stat] : 0
  const closer =
    stat && (isBelow(now.stats[stat], limit?.min) ? change > SOME_PERCENT : change < -SOME_PERCENT)
  const main = "font-semibold text-[16px]"
  return (
    <>
      {closer && (
        <span className={cn("tabular", main)}>
          {limitShort(stat, characterKey)} {whole(stat, now.stats[stat], limit)} →{" "}
          {whole(stat, next.stats[stat], limit)}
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
 * and suggested: what the number rests on the most, and the stats with a range, those worn outside
 * one marked.
 */
export function PanelLine({ now, next, limits, characterKey }: ReadingsProps) {
  const crits = next.critRate !== undefined
  const usual: readonly LimitStat[] = ["critDMG_", "enerRech_"]
  const shown = LIMIT_STATS.filter(stat => {
    const { min, max } = limits[stat] ?? {}
    return min || max || (usual.includes(stat) && (crits || stat !== "critDMG_"))
  })
  const parts = [
    ...(crits
      ? [
          {
            name: t.critRate,
            now: percent(now.critRate ?? 0),
            outside: false,
            next: percent(next.critRate ?? 0),
            warning: next.overflow >= 0.5 && t.overflow(`${Math.round(next.overflow)}%`),
          },
        ]
      : []),
    ...shown.map(stat => {
      const { min, max } = limits[stat] ?? {}
      return {
        name: limitShort(stat, characterKey),
        now: panelText(stat, now.stats[stat]),
        next: panelText(stat, next.stats[stat]),
        outside: isBelow(now.stats[stat], min) || isAbove(now.stats[stat], max),
        warning: min && isBelow(next.stats[stat], min) && t.belowFloor(amountText(stat, min)),
      }
    }),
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
              <span className={cn(part.outside && "text-(--warn)")}>{part.now}</span>
              {part.next !== part.now && ` → ${part.next}`}
            </span>
            {part.warning && <span className="tabular text-(--warn)">{part.warning}</span>}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Why the pieces suggested are not advised, as a tag in place of how many change. */
export function DrawbackTag({ next, characterKey }: Pick<ReadingsProps, "next" | "characterKey">) {
  const missed = next.short > 0 && t.misses(limitShort("enerRech_", characterKey))
  return <Tag tone="warn">{missed || t.lowers(t.kinds[next.kind])}</Tag>
}

/** The reason in full, with what equipping all does about it where there is such a button. */
export function DrawbackLine({ next, characterKey }: Pick<ReadingsProps, "next" | "characterKey">) {
  const number = t.kinds[next.kind]
  return (
    <p className="text-[12px] text-(--warn)">
      {next.short > 0
        ? t.missesLine(limitShort("enerRech_", characterKey), number)
        : t.lowersLine(number)}
      {WINDOWS && t.skipped}
    </p>
  )
}

/** That no pieces are inside the ranges the player set, and where the closest ones are outside. */
export function NoMatchLine({
  closest,
  limits = {},
  characterKey,
}: {
  closest: Reading
  limits?: Limits
  characterKey: string
}) {
  const outside = LIMIT_STATS.flatMap(stat => {
    const limit = limits[stat] ?? {}
    const { min, max } = limit
    const value = closest.stats[stat]
    const name = limitShort(stat, characterKey)
    if (min && isBelow(value, min)) {
      return [t.belowMin(name, whole(stat, value, limit), amountText(stat, min))]
    }
    if (max && isAbove(value, max)) {
      return [t.aboveMax(name, whole(stat, value, limit), amountText(stat, max))]
    }
    return []
  })
  return <p className="text-[12px] text-(--warn)">{t.noMatchLine(outside)}</p>
}
