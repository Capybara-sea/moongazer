// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Advice, DiscAnalysis, Stage, Upgrade } from "@/domain/discAnalysis"
import type { ResourceAction } from "@/domain/discPlanning"
import { itemName } from "@/domain/gameCatalog"
import { statName } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { GameGear } from "@/lib/backend/games"

const t = text.games.discs
export function setName(id: string) {
  return itemName("zzz", "sets", id)
}
export function agentName(id: string) {
  return itemName("zzz", "characters", id)
}
export function stageName(stage: Stage) {
  return stage.sets.map(setName).join(" / ")
}

export function beneficiaries(analysis: DiscAnalysis, stage: Stage) {
  const names = Object.entries(analysis.agents)
    .filter(([, advice]) =>
      advice.stages.some(row => row.sets[0] === stage.sets[0] && row.gain > 0),
    )
    .map(([id]) => agentName(id))
  return names.length ? t.beneficiaries(names) : undefined
}

export function rosterFarming(analysis?: DiscAnalysis | null) {
  if (!analysis || !Object.keys(analysis.agents).length) return
  const stage = analysis.all.stages[0]
  return stage
    ? `${t.rosterFarming}  ${stageName(stage)} · ${t.perDrop(value(stage.gain))}`
    : `${t.rosterFarming}  ${t.noGain}`
}
export function value(n: number) {
  if (n === 0) return "0"
  if (n < 0.0001) return n.toExponential(2)
  return n.toFixed(n < 0.1 ? 4 : 2)
}
export function percent(n: number) {
  if (n > 0 && n < 0.0001) return "<0.01%"
  return `${(100 * Math.min(1, n)).toFixed(n < 0.01 ? 2 : 1)}%`
}
export function craftName(c: ResourceAction) {
  return `${setName(c.set)} · ${c.slot ? t.main(c.slot) : t.slotRandom} · ${t.cost(c.materialCost)}`
}

export function bestUpgrade(advice?: Advice) {
  const top = advice?.upgrades[0]
  return top && top.gain > 0 ? top : undefined
}

export function pieceName(piece: GameGear) {
  return `${setName(piece.set)} [${piece.slot}] +${piece.level} · ${statName(piece.main)}`
}

export function scoped(analysis?: DiscAnalysis | null, agent?: string) {
  return agent && agent !== "all" ? analysis?.agents[agent] : analysis?.all
}

export function discHints(
  gear: GameGear[],
  analysis: DiscAnalysis,
  agent?: string,
  index?: number,
) {
  const discard = index !== undefined && analysis.discard.includes(index)
  const outside = index !== undefined && analysis.outside.includes(index)
  const advice = agent ? analysis.agents[agent] : undefined
  const selected = index === undefined ? undefined : advice?.upgrades.find(u => u.index === index)
  const decision = discard
    ? t.discard
    : outside
      ? t.outside
      : selected?.gain
        ? t.chance(percent(selected.chance))
        : t.retain
  const label = index === undefined ? "" : `${t.chosen} · ${decision}   `
  const status = label + (analysis.complete ? t.totals(analysis.discard.length) : t.partial)
  if (!advice) return [status, agent ? t.inactive : text.games.overlayHint]
  const upgrade = bestUpgrade(advice)
  const piece = upgrade && gear[upgrade.index]
  const next = piece && upgrade ? `${pieceName(piece)} · ${percent(upgrade.chance)}` : t.noGain
  const stage = advice.stages[0]
  const craft = advice.crafts[0]
  return [
    `${t.strengthen}  ${next}    |    ${status}`,
    `${t.farming}  ${stage ? stageName(stage) : t.noGain}    |    ${t.tuning}  ${craft ? craftName(craft) : t.noGain}`,
  ]
}

export type StrategyRow = { upgrade?: Upgrade; decision?: "discard" | "outside" }
export function rowAdvice(analysis: DiscAnalysis, agent?: string) {
  const rows = new Map<number, StrategyRow>()
  for (const upgrade of scoped(analysis, agent)?.upgrades ?? [])
    rows.set(upgrade.index, { upgrade })
  for (const decision of ["discard", "outside"] as const) {
    for (const index of analysis[decision]) rows.set(index, { ...rows.get(index), decision })
  }
  return rows
}
