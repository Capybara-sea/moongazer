// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useState } from "react"
import { defaultDraws, type Policy } from "@/domain/discPolicy"
import { text } from "@/i18n"
import { useDiscStrategyStore } from "@/stores/discStrategyStore"
import { agentName, setName } from "./discAdvice"

const t = text.games.discs
export function DiscSettings({ plan }: { plan: Policy }) {
  const settings = useDiscStrategyStore(s => s.settings)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const sets = [plan.four, ...plan.two]
  function field(key: string, label: string, original: number | undefined) {
    const count = sets.includes(key)
    return (
      <label
        key={key}
        className="mg-field flex min-h-9 items-center gap-1 rounded-[9px] border bg-field px-2.5 text-[12px]"
      >
        <span className="min-w-0 flex-1 truncate text-muted" title={label}>
          {label}
        </span>
        <input
          className="h-8 w-19 min-w-0 bg-transparent text-right outline-none tabular"
          type="number"
          min={count ? 1 : key === "damage" ? 0.0001 : 0}
          max={count ? 100000 : key === "k" ? 1 : undefined}
          step={count ? 1 : "any"}
          required={key !== "k"}
          placeholder={t.auto}
          value={draft[key] ?? original ?? ""}
          onChange={e => {
            const value = e.currentTarget.value
            setDraft(prev => ({ ...prev, [key]: value }))
          }}
          onFocus={e => e.currentTarget.select()}
        />
      </label>
    )
  }
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={event => {
        event.preventDefault()
        const draws = { ...settings.draws }
        for (const key of sets) if (draft[key] !== undefined) draws[key] = Number(draft[key])
        const prefs = {
          lambda: Number(draft.lambda ?? plan.lambda),
          damage: Number(draft.damage ?? plan.damage),
          kMin: draft.k === "" ? undefined : draft.k === undefined ? plan.kMin : Number(draft.k),
        }
        useDiscStrategyStore
          .getState()
          .apply({ agents: { ...settings.agents, [plan.agent]: prefs }, draws })
        setDraft({})
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <strong className="font-semibold text-[13px]">
          {agentName(plan.agent)} · {t.settings}
        </strong>
        <Button type="submit" size="sm" variant="secondary" isDisabled={!Object.keys(draft).length}>
          {t.apply}
        </Button>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {field("lambda", t.lambda, plan.lambda)}
        {field("damage", t.damage, plan.damage)}
        {field("k", t.minimum, plan.kMin)}
      </div>
      <span className="font-medium text-[12px] text-muted">{t.draws}</span>
      <div className="grid gap-2 md:grid-cols-3">
        {sets.map(key => field(key, setName(key), plan.draws[key] ?? defaultDraws))}
      </div>
      <p className="text-[12px] text-muted">{t.editNote}</p>
    </form>
  )
}
