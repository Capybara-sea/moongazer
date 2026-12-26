// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import type { Advice, DiscAnalysis, Stage } from "@/domain/discAnalysis"
import { craftAction } from "@/domain/discPlanning"
import { text } from "@/i18n"
import type { GameGear } from "@/lib/backend/games"
import { DiscActions } from "./DiscActions"
import { agentName, craftName, pieceName, rowAdvice, setName, stageName } from "./discAdvice"
import { discCard, discSummary } from "./discCard"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

const t = text.games.discs
const gear: GameGear[] = ["34300", "32700", "31000", "31400"].map(set => ({
  set,
  main: "hp",
  mainValue: null,
  owner: null,
  ownerUnknown: false,
  locked: false,
  level: 0,
  slot: "1",
  rarity: "S",
  stats: ["crit_", "atk_", "pen"].map(key => ({ key, value: 1 })),
}))

function advice(agent: string, index: number, sets: [string, string], slot?: string): Advice {
  return {
    upgrades: [{ index, agent, gain: 1, chance: 0.25, rare: 0.2, ceiling: 5000, k: 1 }],
    stages: [{ sets, gain: 1 }],
    crafts: [craftAction(sets[0], 1, slot)],
    slots: 6,
    floor: 1,
  }
}

const star = advice("1601", 0, ["34300", "34400"], "2")
const miyabi = advice("1091", 1, ["31000", "31500"])
const shared: Stage = { sets: ["32700", "32800"], gain: 0.8 }
star.stages.push(shared)
miyabi.stages.push(shared)
const analysis: DiscAnalysis = {
  agents: { "1601": star, "1091": miyabi },
  all: {
    ...miyabi,
    slots: 12,
    upgrades: [...miyabi.upgrades, ...star.upgrades],
    stages: [{ ...shared, gain: 1.5 }, ...star.stages.slice(0, 1), ...miyabi.stages.slice(0, 1)],
  },
  discard: [2],
  outside: [3],
  approximate: false,
  complete: true,
}

function render(agent: string, report = analysis) {
  return renderToStaticMarkup(
    <DiscActions analysis={report} gear={gear} agent={agent} filter={vi.fn()} verdict="discard" />,
  )
}

function recommendations(plan: Advice) {
  const upgrade = plan.upgrades[0]
  const disc = upgrade && gear[upgrade.index]
  const stage = plan.stages[0]
  const craft = plan.crafts[0]
  if (!disc || !stage || !craft) throw new Error("Missing synthetic advice")
  return [pieceName(disc), stage.sets.map(setName).join(" / "), craftName(craft)]
}

it("keeps the roster stage and both roster decisions visible alongside Agent actions", () => {
  for (const agent of ["all", "1091", "1601", "1571"]) {
    const html = render(agent)
    const rows = rowAdvice(analysis, agent)
    expect(html.includes(t.disposeNote)).toBe(true)
    expect(html.includes(t.rosterFarming)).toBe(true)
    expect(html.includes(t.perDrop("1.50"))).toBe(true)
    expect(html.includes(t.beneficiaries([agentName("1091"), agentName("1601")]))).toBe(true)
    expect(html.includes(t.farming)).toBe(agent === "1601" || agent === "1091")
    expect(html.split(stageName(shared)).length - 1).toBe(1)
    expect(html.includes(t.inactive)).toBe(agent === "1571")
    for (const label of recommendations(star)) expect(html.includes(label)).toBe(agent === "1601")
    for (const [i, label] of recommendations(miyabi).entries()) {
      expect(html.includes(label)).toBe(agent === "1091" || (agent === "all" && i !== 1))
    }
    expect(rows.has(0)).toBe(agent === "all" || agent === "1601")
    expect(rows.has(1)).toBe(agent === "all" || agent === "1091")
    expect(rows.get(2)?.decision).toBe("discard")
    expect(rows.get(3)?.decision).toBe("outside")
  }
})

it("keeps roster farming visible on summary, unmatched and inactive Agent overlays", () => {
  const focus = { view: "disc", action: "equipped", status: "matched", index: 2 } as const
  const farming = discSummary(gear, analysis).rosterFarming
  expect(farming?.includes(stageName(shared))).toBe(true)
  expect(farming?.includes(t.perDrop("1.50"))).toBe(true)
  expect(
    discCard(gear, { ...focus, status: "waiting", index: undefined }, analysis).rosterFarming,
  ).toBe(farming)
  for (const agent of [undefined, "1571", "1601", "1091"]) {
    const card = discCard(gear, { ...focus, agent }, analysis)
    expect(card.rosterFarming).toBe(farming)
    const summary = card.discAdvice?.join(" ") ?? ""
    expect(summary.includes(t.totals(1))).toBe(true)
    expect(summary.includes(t.chosen)).toBe(true)
    for (const label of recommendations(star))
      expect(summary.includes(label)).toBe(agent === "1601")
    for (const label of recommendations(miyabi))
      expect(summary.includes(label)).toBe(agent === "1091")
  }
  const outside = discCard(gear, { ...focus, index: 3 }, analysis)
  expect(outside.discAdvice?.[0]?.includes(t.outside)).toBe(true)
})

it("does not reuse an Agent stage for an empty or pending roster", () => {
  const noGain = { ...analysis, all: { ...analysis.all, stages: [] } }
  expect(discSummary(gear, noGain).rosterFarming?.includes(t.noGain)).toBe(true)
  expect(render("1601", noGain).includes(t.noGain)).toBe(true)
  const empty = { ...noGain, agents: {} }
  expect(render("all", empty).includes(t.emptyPlan)).toBe(true)
  expect(discSummary(gear, empty).rosterFarming).toBeUndefined()
  expect(discSummary(gear).rosterFarming).toBeUndefined()
})
