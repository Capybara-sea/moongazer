// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { GameGear } from "@/lib/backend/games"
import {
  calibrateK,
  classifyDiscs,
  configureDiscPlans,
  craftAction,
  type DiscAgentPlan,
  farmAction,
  rankResourceActions,
  valueAccountDiscs,
} from "./discPlanning"
import { type DiscPlan, discPlans } from "./discPlans"
import { rateDisc } from "./discScore"

const sunbringer: DiscPlan =
  discPlans.find(plan => plan.agent === "1601") ??
  (() => {
    throw new Error("missing synthetic plan")
  })()

function disc(slot: string, set: string): GameGear {
  const main =
    slot === "1"
      ? "hp"
      : slot === "2"
        ? "atk"
        : slot === "3"
          ? "def"
          : slot === "4"
            ? "crit_"
            : slot === "5"
              ? "fire_dmg_"
              : "def_"
  return {
    set,
    slot,
    level: 0,
    rarity: "S",
    main,
    mainValue: null,
    stats: ["crit_", "def_", "pen", "atk_"]
      .filter(key => key !== main)
      .slice(0, 3)
      .map(key => ({ key, value: 1 })),
    owner: null,
    ownerUnknown: false,
    locked: false,
  }
}

function plan(lambda = 1): DiscAgentPlan {
  return { ...sunbringer, lambda }
}

function completeBuild(): GameGear[] {
  return [
    disc("1", "34300"),
    disc("2", "34300"),
    disc("3", "34300"),
    disc("4", "34300"),
    disc("5", "31000"),
    disc("6", "31000"),
  ]
}

it("assigns one legal four-plus-two build and counts each disc once", () => {
  const pieces = completeBuild()
  const result = valueAccountDiscs(pieces, [plan()])
  expect(result.method).toBe("branch-and-bound")
  expect(result.builds).toHaveLength(1)
  expect(result.builds[0]?.pieces).toHaveLength(6)
  expect(new Set(result.builds[0]?.pieces).size).toBe(6)
  expect(result.unassigned).toEqual([])
  const rolls = pieces.reduce((n, piece) => n + (rateDisc(piece, sunbringer)?.expected ?? 0), 0)
  expect(result.value).toBeCloseTo(rolls)
  expect(valueAccountDiscs(pieces.with(4, disc("5", "31300")), [plan()]).builds).toHaveLength(0)
  expect(valueAccountDiscs(pieces.with(4, disc("5", "34200")), [plan()]).builds).toHaveLength(0)
  expect(
    valueAccountDiscs(pieces.with(4, { ...disc("5", "31000"), main: "ice_dmg_" }), [plan()]).builds,
  ).toHaveLength(0)
})

it("uses lambda when two agents compete for the same legal build", () => {
  const result = valueAccountDiscs(completeBuild(), [plan(1), { ...plan(0.1), agent: "other" }])
  expect(result.builds).toHaveLength(1)
  expect(result.builds[0]?.agent).toBe("1601")
  expect(result.unassigned).toEqual(["other"])
})

it("measures replacement cost before suggesting an unprotected disc can be discarded", () => {
  const gear = [...completeBuild(), disc("1", "99999")]
  const result = classifyDiscs(gear, [plan()])
  expect(result[0]?.disposition).toBe("keep")
  expect(result[6]?.disposition).toBe("discard")
  expect(result[0]?.marginalValue).toBeGreaterThan(0)
  expect(classifyDiscs(gear, [plan()], { synthesisReserve: new Set([6]) })[6]?.disposition).toBe(
    "craft",
  )
})

it("ranks farm and craft actions by expected value per material", () => {
  const result = rankResourceActions([
    farmAction("34300", 4, 2),
    craftAction("34300", 3),
    craftAction("34300", 2, "4"),
  ])
  expect(result.map(action => action.materialCost)).toEqual([2, 3, 6])
})

it("keeps the account preference separate from the per-Agent roll weights", () => {
  const configured = configureDiscPlans(
    discPlans.filter(plan => ["1571", "1601"].includes(plan.agent)),
  )
  expect(configured.find(plan => plan.agent === "1601")?.lambda).toBe(1)
  expect(configured.find(plan => plan.agent === "1571")?.lambda).toBe(0)
  expect(
    configureDiscPlans(discPlans)
      .filter(p => p.lambda > 0)
      .map(p => p.agent),
  ).toEqual(["1091", "1431", "1581", "1601"])
})

it("keeps k at the upper bound when the reference simulation misses a cap", () => {
  const result = calibrateK(
    4000,
    [
      { k: 0.7, average: { crit_: 120 } },
      { k: 1, average: { crit_: 126 } },
    ],
    { crit_: 128 },
    [0.7, 1],
  )
  expect(result.chosen).toBe(1)
  expect(result.reachedCaps).toBe(false)
})
