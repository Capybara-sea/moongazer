// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronDown, Settings2 } from "lucide-react"
import { useId, useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { Fold } from "@/components/Fold"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import type { DiscAnalysis } from "@/domain/discAnalysis"
import { discPlans } from "@/domain/discPlans"
import { activePolicies, type Policy, policyFor } from "@/domain/discPolicy"
import { gameItem, itemName } from "@/domain/gameCatalog"
import { type DisplayRow, statName } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { GameGear } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useDiscStrategyStore } from "@/stores/discStrategyStore"
import { DiscActions } from "./DiscActions"
import { DiscSettings } from "./DiscSettings"
import { ItemArt } from "./GameCards"

const t = text.games.discs
const agents = discPlans.map(({ agent }) => ({
  value: agent,
  label: itemName("zzz", "characters", agent),
}))
const results = ["all", "protected", "unrated"] as const

function Recommendations({ plan }: { plan: Policy }) {
  const sets = [plan.four, ...plan.two].map(key => itemName("zzz", "sets", key))
  const weights = Object.entries(plan.weights)
    .sort((a, b) => b[1] - a[1])
    .map(([stat, weight]) => `${statName(stat)} ×${weight}`)
  return (
    <div className="glass-inset flex items-center gap-3 rounded-[12px] bg-surface-secondary px-3 py-2.5">
      <ItemArt item={gameItem("zzz", "characters", plan.agent)} className="size-12" />
      <div className="flex min-w-0 flex-col gap-1.5 text-[12px]">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            <span className="text-muted">{t.four}</span> {sets[0]}
          </span>
          <span>
            <span className="text-muted">{t.two}</span> {sets.slice(1).join(" / ")}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {["4", "5", "6"].map(slot => (
            <span key={slot}>
              <span className="text-muted">{t.main(slot)}</span>{" "}
              {plan.allowed[slot]?.map(k => statName(k)).join(" / ")}
            </span>
          ))}
        </div>
        <span className="tabular">
          <span className="text-muted">{t.weights}</span> {weights.join(" · ")} · λ {plan.lambda} ·{" "}
          {plan.damage}%
        </span>
      </div>
    </div>
  )
}

type Props = {
  rows: DisplayRow[]
  gear: GameGear[]
  analysis?: DiscAnalysis | null
  agent?: string
  verdict: string
  filter: (key: string, value: string) => void
}

export function DiscRatings({ rows, gear, agent, verdict, filter, analysis }: Props) {
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState(false)
  const id = useId()
  const settings = useDiscStrategyStore(s => s.settings)
  const selected = discPlans.find(p => p.agent === agent)
  const plan = selected && policyFor(selected, settings)
  const roster = activePolicies(settings)
  const counts = { all: rows.length, low: 0, review: 0, keep: 0, protected: 0, unrated: 0 }
  for (const row of rows) counts[row.rating?.verdict ?? "unrated"]++
  return (
    <Panel className="gap-2.5">
      <CardHeader title={t.title}>
        <LabeledSelect
          label={t.agent}
          value={agent ?? "all"}
          options={[{ value: "all", label: t.roster }, ...agents]}
          onChange={value => filter("discAgent", value)}
        />
        {plan && (
          <Button size="sm" variant="secondary" aria-expanded={edit} onPress={() => setEdit(!edit)}>
            <Settings2 size={14} aria-hidden />
            {t.settings}
          </Button>
        )}
        <Button
          size="sm"
          variant="tertiary"
          aria-expanded={open}
          aria-controls={id}
          onPress={() => setOpen(!open)}
        >
          {t.rules}
          <ChevronDown
            size={14}
            aria-hidden
            className={cn("mg-fold-arrow text-muted", open && "rotate-180")}
          />
        </Button>
      </CardHeader>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 font-medium text-[12px] text-muted">{t.strategy}</span>
        {roster.map(p => (
          <Button
            key={p.agent}
            size="sm"
            aria-pressed={p.agent === agent}
            variant={p.agent === agent ? "secondary" : "tertiary"}
            onPress={() => filter("discAgent", p.agent === agent ? "all" : p.agent)}
          >
            <ItemArt item={gameItem("zzz", "characters", p.agent)} className="size-6" />
            {itemName("zzz", "characters", p.agent)}{" "}
            <span className="text-muted tabular">λ {p.lambda}</span>
          </Button>
        ))}
      </div>
      {plan && edit && <DiscSettings key={plan.agent} plan={plan} />}
      {analysis ? (
        <DiscActions {...{ analysis, gear, agent, verdict, filter }} />
      ) : (
        <p className="text-[12px] text-muted">{analysis === null ? t.analysisError : t.analysis}</p>
      )}
      {plan && <Recommendations plan={plan} />}
      <div className="flex flex-wrap gap-2">
        {results.map(key => {
          if (key === "unrated" && !counts[key] && verdict !== key) return null
          const active = verdict === key
          return (
            <Button
              key={key}
              size="sm"
              variant={active ? "secondary" : "tertiary"}
              aria-pressed={active}
              onPress={() => filter("discVerdict", active ? "all" : key)}
            >
              {key === "all" ? text.games.all : t.result[key]}
              <span className="font-semibold tabular">{formatNumber(counts[key])}</span>
            </Button>
          )
        })}
      </div>
      <div className="text-[12px] text-muted leading-relaxed">
        <p>{t.agentOnly}</p>
        <Fold open={open} id={id} className="flex flex-col gap-1 pt-2">
          <p>{t.formula}</p>
          <p>{t.estimate}</p>
          <p>{t.decision}</p>
          <p>{t.dropNote}</p>
          <p>{t.limits}</p>
          {verdict !== "discard" && verdict !== "outside" && <p>{t.disposeNote}</p>}
        </Fold>
      </div>
    </Panel>
  )
}
