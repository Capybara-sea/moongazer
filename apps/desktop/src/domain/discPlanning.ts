// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { GameGear } from "@/lib/backend/games"
import type { DiscPlan } from "./discPlans"
import { cappedWeightedValue, type DiscProjection, discMains, rateDisc } from "./discScore"

const slots = ["1", "2", "3", "4", "5", "6"] as const

export const DEFAULT_DISC_LAMBDAS: Readonly<Record<string, number>> = {
  "1091": 1,
  "1431": 1,
  "1581": 1,
  "1601": 1,
}

export type DiscAgentPlan = DiscPlan & {
  /** Account-level preference. A value of 0 leaves the Agent out of planning. */
  lambda: number
  /** Reference number of drops used to calibrate this plan's k range. */
  referencePieces?: number
  /** The allowed k range after the reference simulation. */
  kRange?: readonly [number, number]
  /** Optional hard caps, expressed in the same units as the configured stat. */
  caps?: Readonly<Record<string, number>>
}

export type DiscPlanningOptions = {
  maxCandidatesPerSlot?: number
  exactAgentLimit?: number
  discardValue?: number
  synthesisReserve?: ReadonlySet<number>
}

export type DiscCandidate = {
  index: number
  agent: string
  projection: DiscProjection
  baseValue: number
  category: "four" | "two"
}

export type DiscBuild = {
  agent: string
  pieces: number[]
  value: number
  weightedValue: number
  method: "reference-dp"
}

export type AccountDiscValuation = {
  value: number
  builds: DiscBuild[]
  unassigned: string[]
  method: "branch-and-bound" | "greedy"
}

export type DiscDisposition = "keep" | "craft" | "discard"

export type DiscDispositionRow = {
  index: number
  disposition: DiscDisposition
  marginalValue: number
  currentValue: number
  replacementValue: number
}

export type ResourceAction = {
  kind: "farm" | "craft"
  set: string
  slot?: string
  materialCost: number
  expectedValue: number
  valuePerMaterial: number
}

export type KCalibrationSample = {
  k: number
  average: Readonly<Record<string, number>>
}

export type KCalibrationResult = {
  referencePieces: number
  chosen: number
  reachedCaps: boolean
}

export function configureDiscPlans(
  plans: readonly DiscPlan[],
  lambdas: Readonly<Record<string, number>> = DEFAULT_DISC_LAMBDAS,
): DiscAgentPlan[] {
  return plans.map(plan => ({ ...plan, lambda: lambdas[plan.agent] ?? 0 }))
}

/**
 * Chooses k from an already-run reference simulation. The simulation owns
 * drop and main-stat probabilities, so this function never hides a probability
 * table in the scoring domain.
 */
export function calibrateK(
  referencePieces: number,
  samples: readonly KCalibrationSample[],
  caps: Readonly<Record<string, number>>,
  range: readonly [number, number],
): KCalibrationResult {
  const [low, high] = range
  const candidates = samples.filter(sample => sample.k >= low && sample.k <= high)
  const distance = (sample: KCalibrationSample) =>
    Object.entries(caps).reduce((total, [stat, cap]) => {
      const gap = Math.max(0, cap - (sample.average[stat] ?? 0))
      return total + gap / Math.max(cap, 1e-9)
    }, 0)
  const reached = candidates.filter(sample => distance(sample) <= 1e-9)
  const chosen = reached.toSorted((a, b) => a.k - b.k)[0]?.k ?? high
  return {
    referencePieces,
    chosen,
    reachedCaps: reached.length > 0,
  }
}

function mainKey(key: string) {
  if (key === "crit_rate_") return "crit_"
  if (key === "pen_ratio_") return "pen_"
  return key
}

function category(plan: DiscPlan, set: string) {
  if (set === plan.four) return "four" as const
  if (plan.two.includes(set)) return "two" as const
  return undefined
}

function projectedValue(projection: DiscProjection, plan: DiscAgentPlan) {
  return plan.caps
    ? cappedWeightedValue(
        projection.currentByStat,
        projection.expectedByStat,
        plan.weights,
        plan.caps,
      )
    : projection.expected
}

function candidateFor(
  gear: readonly GameGear[],
  index: number,
  plan: DiscAgentPlan,
  blocked: ReadonlySet<number>,
): DiscCandidate | undefined {
  if (blocked.has(index)) return undefined
  const disc = gear[index]
  if (!disc || disc.ownerUnknown || (disc.owner !== null && disc.owner !== plan.agent))
    return undefined
  const kind = category(plan, disc.set)
  if (!kind) return undefined
  if (!validMain(plan, disc.slot, disc.main)) return undefined
  const projection = rateDisc(disc, plan)
  if (!projection) return undefined
  return {
    index,
    agent: plan.agent,
    projection,
    baseValue: projectedValue(projection, plan),
    category: kind,
  }
}

function bestBuild(
  gear: readonly GameGear[],
  plan: DiscAgentPlan,
  blocked: ReadonlySet<number>,
  options: Required<Pick<DiscPlanningOptions, "maxCandidatesPerSlot">>,
): DiscBuild | undefined {
  const bySlot = new Map<string, DiscCandidate[]>()
  for (const [index, disc] of gear.entries()) {
    const candidate = candidateFor(gear, index, plan, blocked)
    if (!candidate) continue
    const list = bySlot.get(disc.slot) ?? []
    list.push(candidate)
    bySlot.set(disc.slot, list)
  }
  for (const slot of slots) {
    const candidates = bySlot.get(slot)
    if (!candidates) return undefined
    candidates.sort((a, b) => b.baseValue - a.baseValue)
    bySlot.set(
      slot,
      [plan.four, ...plan.two].flatMap(set =>
        candidates.filter(c => gear[c.index]?.set === set).slice(0, options.maxCandidatesPerSlot),
      ),
    )
  }

  type State = { four: number; two: number; pair?: string; value: number; pieces: number[] }
  let states = new Map<string, State>([["0/0", { four: 0, two: 0, value: 0, pieces: [] }]])
  for (const slot of slots) {
    const next = new Map<string, State>()
    for (const state of states.values()) {
      for (const candidate of bySlot.get(slot) ?? []) {
        const four = state.four + (candidate.category === "four" ? 1 : 0)
        const two = state.two + (candidate.category === "two" ? 1 : 0)
        if (four > 4 || two > 2) continue
        const set = gear[candidate.index]?.set
        if (candidate.category === "two" && state.pair && set !== state.pair) continue
        const pair = candidate.category === "two" ? set : state.pair
        const key = `${four}/${two}/${pair ?? ""}`
        const value = state.value + candidate.baseValue
        const previous = next.get(key)
        if (!previous || value > previous.value) {
          next.set(key, { four, two, pair, value, pieces: [...state.pieces, candidate.index] })
        }
      }
    }
    states = next
  }
  const result = [...states.values()].sort((a, b) => b.value - a.value)[0]
  if (!result) return undefined
  return {
    agent: plan.agent,
    pieces: result.pieces,
    value: result.value,
    weightedValue: result.value * Math.max(0, plan.lambda),
    method: "reference-dp",
  }
}

function planOrder(plans: readonly DiscAgentPlan[]) {
  return plans
    .filter(plan => Number.isFinite(plan.lambda) && plan.lambda > 0)
    .toSorted((a, b) => b.lambda - a.lambda)
}

function greedy(
  gear: readonly GameGear[],
  plans: readonly DiscAgentPlan[],
  options: Required<Pick<DiscPlanningOptions, "maxCandidatesPerSlot">>,
): AccountDiscValuation {
  const used = new Set<number>()
  const builds: DiscBuild[] = []
  const unassigned: string[] = []
  for (const plan of planOrder(plans)) {
    const build = bestBuild(gear, plan, used, options)
    if (!build) {
      unassigned.push(plan.agent)
      continue
    }
    builds.push(build)
    for (const piece of build.pieces) used.add(piece)
  }
  return {
    value: builds.reduce((sum, build) => sum + build.weightedValue, 0),
    builds,
    unassigned,
    method: "greedy",
  }
}

function branchAndBound(
  gear: readonly GameGear[],
  plans: readonly DiscAgentPlan[],
  options: Required<Pick<DiscPlanningOptions, "maxCandidatesPerSlot">>,
): AccountDiscValuation {
  const ordered = planOrder(plans)
  let best: AccountDiscValuation = {
    value: 0,
    builds: [],
    unassigned: [],
    method: "branch-and-bound",
  }
  function visit(position: number, used: Set<number>, builds: DiscBuild[]) {
    if (position === ordered.length) {
      const value = builds.reduce((sum, build) => sum + build.weightedValue, 0)
      if (value > best.value)
        best = { value, builds: [...builds], unassigned: [], method: "branch-and-bound" }
      return
    }
    const plan = ordered[position]
    if (!plan) return
    const build = bestBuild(gear, plan, used, options)
    if (build) {
      const next = new Set(used)
      for (const piece of build.pieces) next.add(piece)
      builds.push(build)
      visit(position + 1, next, builds)
      builds.pop()
    }
    visit(position + 1, used, builds)
  }
  visit(0, new Set(), [])
  const assigned = new Set(best.builds.map(build => build.agent))
  best.unassigned = ordered.map(plan => plan.agent).filter(agent => !assigned.has(agent))
  return best
}

/**
 * Computes one legal six-slot build per Agent and assigns each disc once.
 * Small rosters use branch-and-bound. Larger rosters use a deterministic
 * greedy pass to keep the UI responsive while preserving the same constraints.
 */
export function valueAccountDiscs(
  gear: readonly GameGear[],
  plans: readonly DiscAgentPlan[],
  options: DiscPlanningOptions = {},
): AccountDiscValuation {
  const resolved = {
    maxCandidatesPerSlot: options.maxCandidatesPerSlot ?? 12,
    exactAgentLimit: options.exactAgentLimit ?? 8,
  }
  if (plans.length <= resolved.exactAgentLimit) return branchAndBound(gear, plans, resolved)
  return greedy(gear, plans, resolved)
}

/**
 * Measures the account-level opportunity cost of removing each unprotected
 * disc. A zero marginal value is the only discard suggestion produced here.
 */
export function classifyDiscs(
  gear: readonly GameGear[],
  plans: readonly DiscAgentPlan[],
  options: DiscPlanningOptions = {},
): DiscDispositionRow[] {
  const full = valueAccountDiscs(gear, plans, options)
  const threshold = options.discardValue ?? 1e-8
  return gear.map((disc, index) => {
    const replacement = valueAccountDiscs(
      gear.filter((_, candidate) => candidate !== index),
      plans,
      options,
    )
    const marginalValue = Math.max(0, full.value - replacement.value)
    const protectedPiece = disc.locked || disc.ownerUnknown || disc.owner !== null || disc.level > 0
    const disposition: DiscDisposition = protectedPiece
      ? "keep"
      : options.synthesisReserve?.has(index)
        ? "craft"
        : marginalValue <= threshold
          ? "discard"
          : "keep"
    return {
      index,
      disposition,
      marginalValue,
      currentValue: full.value,
      replacementValue: replacement.value,
    }
  })
}

/** Ranks farming or crafting actions once a drop model supplies expected values. */
export function rankResourceActions(actions: readonly ResourceAction[]) {
  return actions
    .filter(action => action.materialCost > 0 && Number.isFinite(action.expectedValue))
    .map(action => ({ ...action, valuePerMaterial: action.expectedValue / action.materialCost }))
    .toSorted((a, b) => b.valuePerMaterial - a.valuePerMaterial)
}

export function craftAction(set: string, expectedValue: number, slot?: string): ResourceAction {
  const materialCost = slot === undefined ? 3 : 6
  return {
    kind: "craft",
    set,
    slot,
    materialCost,
    expectedValue,
    valuePerMaterial: expectedValue / materialCost,
  }
}

export function farmAction(set: string, expectedValue: number, materialCost = 1): ResourceAction {
  return {
    kind: "farm",
    set,
    materialCost,
    expectedValue,
    valuePerMaterial: expectedValue / materialCost,
  }
}

export function validMain(plan: DiscPlan, slot: string, main: string) {
  if (Number(slot) <= 3) return true
  const key = mainKey(main)
  return discMains[slot]?.includes(key) === true && plan.mains.includes(key)
}
