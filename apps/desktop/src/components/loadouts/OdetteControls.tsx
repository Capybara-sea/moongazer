// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { RotateCcw } from "lucide-react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import {
  BUFF_KEYS,
  type BuffKey,
  type Buffs,
  DEFAULT_ODETTE_FILTERS,
  type OdetteFilters,
} from "@/domain/loadouts/odetteFilters"
import { presetFor } from "@/domain/loadouts/profiles"
import { statName } from "@/domain/names"
import { text } from "@/i18n"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { SetSelectors } from "./SetSelectors"

const t = text.loadouts
type Field = BuffKey | "minRecharge"

function label(key: Field) {
  switch (key) {
    case "minRecharge":
      return t.minRecharge
    case "atk":
      return t.flatAttack
    case "atk_":
      return t.attackBonus
    case "allDmg":
      return t.allDamage
    case "stellarDmg":
      return t.stellarDamage
    default:
      return statName(key)
  }
}

export function OdetteControls({ applied }: { applied: OdetteFilters }) {
  const [sets, setSets] = useState(applied.sets)
  const [draft, setDraft] = useState<Partial<Record<Field, string>>>({})
  function input(key: Field) {
    const amount = key === "minRecharge" ? applied.minRecharge : (applied.buffs[key] ?? 0)
    return draft[key] ?? String(amount)
  }
  function invalid(key: Field) {
    const raw = input(key)
    return (
      raw === "" || !Number.isFinite(Number(raw)) || Number(raw) < (key === "minRecharge" ? 100 : 0)
    )
  }
  function field(key: Field) {
    return (
      <label
        key={key}
        className="mg-field flex h-9 items-center gap-2 rounded-[9px] border bg-field px-2.5 text-[13px]"
        data-invalid={invalid(key) || undefined}
      >
        <span className="flex-1 text-muted">{label(key)}</span>
        <input
          className="tabular h-8 w-20 min-w-0 bg-transparent text-right outline-none"
          type="number"
          inputMode="decimal"
          min={key === "minRecharge" ? 100 : 0}
          step="any"
          required
          aria-invalid={invalid(key)}
          value={input(key)}
          onFocus={event => event.currentTarget.select()}
          onChange={event => {
            const value = event.currentTarget.value
            setDraft(previous => ({ ...previous, [key]: value }))
          }}
        />
        {key !== "atk" && key !== "eleMas" && <span className="text-muted">%</span>}
      </label>
    )
  }

  const minRecharge = Number(input("minRecharge"))
  const buffs: Buffs = {}
  for (const key of BUFF_KEYS) {
    const value = Number(input(key))
    if (value > 0) buffs[key] = value
  }
  const dirty =
    sets.join() !== applied.sets.join() ||
    minRecharge !== applied.minRecharge ||
    BUFF_KEYS.some(key => buffs[key] !== applied.buffs[key])
  const error = invalid("minRecharge")
    ? t.invalidRecharge
    : BUFF_KEYS.some(invalid)
      ? t.invalidBuff
      : undefined
  const { filter } = useLoadoutStore.getState()
  return (
    <Panel>
      <form
        className="flex flex-col gap-3"
        onSubmit={event => {
          event.preventDefault()
          if (!error && dirty) filter({ odetteFilters: { sets, minRecharge, buffs } })
        }}
      >
        <CardHeader title={t.search}>
          <Button
            type="button"
            className="btn-s text-[12px]"
            variant="outline"
            onPress={() => {
              setSets([])
              setDraft({})
              filter({ odetteFilters: DEFAULT_ODETTE_FILTERS })
            }}
          >
            <RotateCcw className="size-3.5" />
            {t.reset}
          </Button>
          <Button type="submit" className="btn-s text-[12px]" isDisabled={!!error || !dirty}>
            {t.rerunSearch}
          </Button>
        </CardHeader>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(224px,1fr))] gap-2">
          <SetSelectors
            sets={sets}
            preferred={presetFor("Odette")?.sets ?? []}
            onChange={setSets}
          />
          {field("minRecharge")}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="font-medium text-[13px]">{t.externalBuffs}</h3>
          <span className="text-[12px] text-muted">{t.buffHint}</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-2">
          {BUFF_KEYS.map(field)}
        </div>
        {error ? (
          <p className="text-[12px] text-(--err)" role="alert">
            {error}
          </p>
        ) : (
          dirty && (
            <p className="text-[12px] text-muted" role="status">
              {t.pendingFilters}
            </p>
          )
        )}
      </form>
    </Panel>
  )
}
