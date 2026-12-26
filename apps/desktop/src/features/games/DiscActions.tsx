// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import {
  ChartNoAxesColumnIncreasing,
  Disc3,
  Route,
  SlidersHorizontal,
  UsersRound,
} from "lucide-react"
import { type ReactNode, useState } from "react"
import type { Advice, DiscAnalysis } from "@/domain/discAnalysis"
import { catalogDisc } from "@/domain/discRecognition"
import { discValues } from "@/domain/discScore"
import { statName } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { GameGear } from "@/lib/backend/games"
import { cn } from "@/lib/cn"
import {
  agentName,
  beneficiaries,
  bestUpgrade,
  craftName,
  percent,
  pieceName,
  scoped,
  stageName,
  value,
} from "./discAdvice"

const t = text.games.discs
type TileProps = { name: string; icon: ReactNode; main: string; info?: string; detail?: string }
function Tile({ name, icon, main, info, detail }: TileProps) {
  return (
    <div className="glass-inset flex min-w-0 flex-col gap-1 rounded-[12px] bg-surface-secondary px-3.5 py-3 tabular">
      <span className="flex items-center gap-1.5 font-medium text-[12px] text-muted">
        {icon}
        {name}
      </span>
      <strong className="font-semibold text-[14px] leading-snug wrap-anywhere">{main}</strong>
      {info && <span className="text-[12px] text-(--accent-text)">{info}</span>}
      {detail && <span className="text-[11px] text-muted leading-snug">{detail}</span>}
    </div>
  )
}

type Ranking = { name: string; rows: { label: string; amount: string; detail?: string }[] }

function Comparison({ analysis, advice }: { analysis: DiscAnalysis; advice?: Advice }) {
  const individual = advice && advice !== analysis.all
  const groups: Ranking[] = [
    {
      name: t.rosterFarming,
      rows: analysis.all.stages.map(s => ({
        label: stageName(s),
        amount: t.perDrop(value(s.gain)),
        detail: beneficiaries(analysis, s),
      })),
    },
  ]
  if (individual)
    groups.push({
      name: t.farming,
      rows: advice.stages.map(s => ({ label: stageName(s), amount: t.perDrop(value(s.gain)) })),
    })
  if (advice)
    groups.push({
      name: t.tuning,
      rows: advice.crafts.map(c => ({
        label: craftName(c),
        amount: t.perMaterial(value(c.valuePerMaterial)),
      })),
    })
  return (
    <div
      className={cn(
        "grid gap-x-5 gap-y-3 rounded-[12px] border border-border p-3 text-[12px] tabular",
        individual ? "lg:grid-cols-3" : advice && "md:grid-cols-2",
      )}
    >
      {groups.map(({ name, rows }) => (
        <div key={name} className="min-w-0">
          <strong className="font-semibold">{name}</strong>
          {!rows.length && <p className="mt-1 text-muted">{t.noGain}</p>}
          <ol className="mt-1 max-h-52 divide-y divide-(--separator) overflow-y-auto pr-2">
            {rows.map((row, i) => (
              <li
                key={row.label}
                className="flex flex-wrap items-center justify-between gap-x-3 py-1.5"
              >
                <span className={cn(!i && "font-semibold text-(--accent-text)")}>{row.label}</span>
                <span className="text-muted">{row.amount}</span>
                {row.detail && (
                  <span className="basis-full text-[11px] text-muted">{row.detail}</span>
                )}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}
type Props = {
  analysis: DiscAnalysis
  gear: GameGear[]
  agent?: string
  filter: (key: string, value: string) => void
  verdict: string
}
export function DiscActions({ analysis, gear, agent, filter, verdict }: Props) {
  const [expanded, setExpanded] = useState(false)
  const advice = scoped(analysis, agent)
  const upgrade = bestUpgrade(advice)
  const raw = upgrade && gear[upgrade.index]
  const piece = raw && catalogDisc(raw)
  const stage = advice?.stages[0]
  const globalStage = analysis.all.stages[0]
  const individual = advice && advice !== analysis.all
  const craft = advice?.crafts[0]
  const alt = advice?.crafts.find(c => c.set === craft?.set && !!c.slot !== !!craft?.slot)
  const total = agent && agent !== "all" ? 6 : Object.keys(analysis.agents).length * 6
  const stats =
    piece &&
    discValues(piece)
      .map(({ key, value }) => `${statName(key, false)} ${value}${key.endsWith("_") ? "%" : ""}`)
      .join(" · ")
  const choices: [string, string, number][] = [
    ["upgrade", t.enhancing, advice?.upgrades.filter(r => r.gain > 0).length ?? 0],
    ["discard", t.discard, analysis.discard.length],
    ["outside", t.outside, analysis.outside.length],
  ]
  if (!Object.keys(analysis.agents).length)
    return <p className="text-[13px] text-muted">{t.emptyPlan}</p>
  return (
    <>
      {!advice && <p className="text-[12px] text-muted">{t.inactive}</p>}
      <div
        className={cn(
          "grid gap-2",
          individual ? "md:grid-cols-2 xl:grid-cols-4" : advice && "lg:grid-cols-3",
        )}
      >
        {advice && (
          <Tile
            name={t.strengthen}
            icon={<ChartNoAxesColumnIncreasing size={15} aria-hidden />}
            main={piece ? pieceName(piece) : t.noGain}
            info={
              upgrade && `${t.chance(percent(upgrade.chance))} · ${t.gain(value(upgrade.gain))}`
            }
            detail={
              stats &&
              upgrade &&
              (!agent || agent === "all" ? `${agentName(upgrade.agent)} · ` : "") + stats
            }
          />
        )}
        {individual && (
          <Tile
            name={t.farming}
            icon={<Route size={15} aria-hidden />}
            main={stage ? stageName(stage) : t.noGain}
            info={stage && t.perDrop(value(stage.gain))}
            detail={stage && "50% / 50%"}
          />
        )}
        <Tile
          name={t.rosterFarming}
          icon={<UsersRound size={15} aria-hidden />}
          main={globalStage ? stageName(globalStage) : t.noGain}
          info={globalStage && t.perDrop(value(globalStage.gain))}
          detail={globalStage && beneficiaries(analysis, globalStage)}
        />
        {advice && (
          <Tile
            name={t.tuning}
            icon={<Disc3 size={15} aria-hidden />}
            main={craft ? craftName(craft) : t.noGain}
            info={craft && t.perMaterial(value(craft.valuePerMaterial))}
            detail={
              alt &&
              (alt.slot ? t.main(alt.slot) : t.slotRandom) +
                " · " +
                t.perMaterial(value(alt.valuePerMaterial))
            }
          />
        )}
      </div>
      {expanded && <Comparison analysis={analysis} advice={advice} />}
      <div className="flex flex-wrap items-center gap-2">
        {choices.map(([key, label, n]) => (
          <Button
            key={key}
            size="sm"
            variant={verdict === key ? "primary" : "secondary"}
            aria-pressed={verdict === key}
            onPress={() => filter("discVerdict", verdict === key ? "all" : key)}
          >
            {label} <span className="font-semibold tabular">{n}</span>
          </Button>
        ))}
        {advice && (
          <span className="text-[12px] text-muted">
            {t.coverage(advice.slots, total)} {advice.slots < total && t.holes}{" "}
            {agent &&
              agent !== "all" &&
              (advice.floor === 1 ? " · k = 1" : ` · k ${Number(advice.floor.toFixed(3))}–1`)}
          </span>
        )}
        <Button
          className="ml-auto"
          size="sm"
          variant="tertiary"
          aria-expanded={expanded}
          onPress={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal size={14} aria-hidden />
          {t.rankTitle}
        </Button>
      </div>
      {(verdict === "discard" || verdict === "outside") && (
        <p className="text-[12px] text-muted leading-relaxed">{t.disposeNote}</p>
      )}
      {!analysis.complete && <p className="text-(--warn) text-[12px]">{t.partial}</p>}
      {analysis.approximate && <p className="text-(--warn) text-[12px]">{t.approximate}</p>}
    </>
  )
}
