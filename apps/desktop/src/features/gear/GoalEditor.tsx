// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type ReactNode, useState } from "react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { BY_WEIGHTS, CRIT_CAPS, ER_FLOORS, type GearBuild } from "@/domain/gear"
import type { BuildGoal } from "@/domain/gearTeamSearch"
import { text } from "@/i18n"
import { entryName } from "./names"

const t = text.gear.builds
const FIELD =
  "mg-field flex h-9 w-28 flex-none items-center gap-1 rounded-[8px] border bg-(--field-background) px-2.5 text-[13px]"

type Props = {
  build: GearBuild
  /** What the build goes by now, its defaults filled in. */
  goal: BuildGoal
  /** The entries it can go by, by their titles. */
  entries: readonly string[]
  /** The least Energy Recharge it asks for now; none for no limit. */
  erFloor: number | undefined
  onChange: (build: GearBuild) => void
}

/** What a build's pieces are compared by: the entry, the CRIT Rate that counts, and the ER asked for. */
export function GoalEditor({ build, goal, entries, erFloor, onChange }: Props) {
  const { entry, autoCap } = goal
  const auto = autoCap === undefined ? t.critCapPlain : t.critCapAuto(Math.round(autoCap))
  return (
    <>
      <EditRow label={t.entry}>
        <LabeledSelect
          label={t.entry}
          value={entry}
          options={[...entries, BY_WEIGHTS].map(value => ({ value, label: entryName(value) }))}
          onChange={value => onChange({ ...build, entry: value })}
        />
      </EditRow>
      {(autoCap !== undefined || build.critCap !== undefined) && (
        <EditRow label={t.critCap}>
          <PercentField
            label={t.critCap}
            value={build.critCap}
            placeholder={auto}
            limits={CRIT_CAPS}
            onCommit={critCap => onChange({ ...build, critCap })}
          />
        </EditRow>
      )}
      <EditRow label={t.erFloor}>
        <PercentField
          label={t.erFloor}
          value={erFloor}
          placeholder={t.erFloorNone}
          limits={ER_FLOORS}
          onCommit={floor => onChange({ ...build, erFloor: floor ?? null })}
        />
        {build.erFloor === undefined && erFloor !== undefined && (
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
  value: number | undefined
  /** What stands for an empty field. */
  placeholder: string
  limits: readonly [number, number]
  onCommit: (value: number | undefined) => void
}

/** A percentage that may be left empty; a number out of its limits is not taken. */
function PercentField({ label, value, placeholder, limits: [low, high], onCommit }: FieldProps) {
  const [typed, setTyped] = useState(value === undefined ? "" : String(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    setTyped(value === undefined ? "" : String(value))
  }
  return (
    <label className={FIELD}>
      <span className="sr-only">{label}</span>
      <input
        type="number"
        min={low}
        max={high}
        value={typed}
        placeholder={placeholder}
        onChange={e => {
          const next = e.currentTarget.value
          const n = Number(next)
          setTyped(next)
          if (next === "") onCommit(undefined)
          else if (Number.isInteger(n) && n >= low && n <= high) onCommit(n)
        }}
        onBlur={() => setTyped(value === undefined ? "" : String(value))}
        className="tabular w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-muted"
      />
      {typed !== "" && <span className="text-muted">%</span>}
    </label>
  )
}
