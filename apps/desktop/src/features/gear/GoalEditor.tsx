// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type ReactNode, useState } from "react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Tip } from "@/components/Tip"
import {
  BY_WEIGHTS,
  type GearBuild,
  isRange,
  LIMIT_STATS,
  type Limit,
  type LimitStat,
  type Limits,
  limitTop,
} from "@/domain/gear"
import type { BuildGoal } from "@/domain/gearTeamSearch"
import { text } from "@/i18n"
import { entryName, isPercent, limitName } from "./names"

const t = text.gear.builds
const FIELD =
  "mg-field flex h-8 w-[100px] flex-none items-center gap-1 rounded-[8px] border bg-(--field-background) px-2 text-[13px]"

type Props = {
  build: GearBuild
  /** What the build goes by now, its defaults filled in. */
  goal: BuildGoal
  /** The entries it can go by, by their titles. */
  entries: readonly string[]
  characterKey: string
  /** The ranges it asks for, the default's included. */
  limits: Limits
  onChange: (build: GearBuild) => void
}

/** What a build's pieces are compared by: the entry, and the range each stat on the panel has to be in. */
export function GoalEditor(props: Props) {
  const { build, goal, entries, characterKey, limits, onChange } = props
  const { entry, autoCap } = goal
  const set = (stat: LimitStat, limit: Limit) => {
    if (!isRange(limit)) return
    const { [stat]: _, ...rest } = build.limits ?? {}
    const empty = limit.min === undefined && limit.max === undefined
    onChange({ ...build, limits: empty ? rest : { ...rest, [stat]: limit } })
  }
  return (
    <>
      <div className="flex">
        <LabeledSelect
          label={t.entry}
          value={entry}
          options={[...entries, BY_WEIGHTS].map(value => ({ value, label: entryName(value) }))}
          onChange={value => onChange({ ...build, entry: value })}
        />
      </div>
      <EditRow label={t.limits}>
        <ul className="grid w-full grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-x-8 gap-y-2">
          {LIMIT_STATS.map(stat => {
            const name = limitName(stat, characterKey)
            if (!name) return null
            const own = build.limits?.[stat] ?? {}
            // Emptied where the default has a least amount, it is none, not the default again.
            const none = stat === "enerRech_" ? null : undefined
            const auto =
              stat !== "critRate_"
                ? t.noLimit
                : autoCap === undefined
                  ? t.auto
                  : t.autoCap(Math.round(autoCap))
            return (
              <li key={stat} className="flex items-center gap-2 text-[13px]">
                <Tip whenCut content={name} className="min-w-0 flex-1 truncate">
                  {name}
                </Tip>
                <AmountField
                  label={t.minOf(name)}
                  stat={stat}
                  value={limits[stat]?.min ?? undefined}
                  placeholder={t.noLimit}
                  onCommit={min => set(stat, { ...own, min: min ?? none })}
                />
                <span aria-hidden className="text-muted">
                  –
                </span>
                <AmountField
                  label={t.maxOf(name)}
                  stat={stat}
                  value={own.max}
                  placeholder={auto}
                  onCommit={max => set(stat, { ...own, max })}
                />
              </li>
            )
          })}
        </ul>
        <span className="text-[12px] text-muted">{t.limitsLine}</span>
        {build.limits?.enerRech_?.min === undefined && limits.enerRech_?.min && (
          <span className="text-[12px] text-muted">{t.erFloorHint}</span>
        )}
      </EditRow>
    </>
  )
}

/** One thing of a build that can be changed, under its name. */
export function EditRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}

type FieldProps = {
  label: string
  stat: LimitStat
  value: number | undefined
  /** What stands for an empty field. */
  placeholder: string
  onCommit: (value: number | undefined) => void
}

/**
 * An amount of a stat that may be left empty, taken once typed in full: half of one would leave out
 * every combination. One the stat cannot be set to gives way to the one before.
 */
function AmountField({ label, stat, value, placeholder, onCommit }: FieldProps) {
  const [typed, setTyped] = useState(value === undefined ? "" : String(value))
  const [shown, setShown] = useState(value)
  const [edited, setEdited] = useState(false)
  if (shown !== value) {
    setShown(value)
    setTyped(value === undefined ? "" : String(value))
  }
  const commit = (input: HTMLInputElement) => {
    const n = Number(typed)
    // What is no number at all reads as empty, and stays in the field unless it is taken out.
    const bad = input.validity.badInput
    if (bad) input.value = ""
    setTyped(value === undefined ? "" : String(value))
    setEdited(false)
    // One typed anew counts even where it is the default's.
    if (!edited || bad) return
    if (typed === "") onCommit(undefined)
    else if (Number.isInteger(n) && n > 0 && n <= limitTop(stat)) onCommit(n)
  }
  return (
    <label className={FIELD}>
      <span className="sr-only">{label}</span>
      <input
        type="number"
        min={1}
        max={limitTop(stat)}
        value={typed}
        placeholder={placeholder}
        onChange={e => {
          setTyped(e.currentTarget.value)
          setEdited(true)
        }}
        onKeyDown={e => {
          if (e.key === "Enter") e.currentTarget.blur()
        }}
        onBlur={e => commit(e.currentTarget)}
        className="tabular w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-muted"
      />
      {typed !== "" && isPercent(stat) && <span className="text-muted">%</span>}
    </label>
  )
}
