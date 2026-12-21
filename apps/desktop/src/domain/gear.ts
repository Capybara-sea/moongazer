// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The artifact builds a player keeps for a character: the sets, and the main stats sands, goblet
 * and circlet may have. With them, saved per account: the build each character is geared by, the
 * player's own stat weights, the tiers characters are ranked in to pick their pieces, and the
 * characters whose pieces stay as they are.
 */

import { WEIGHTED } from "./artifactMark"
import type { Weights } from "./artifactMarkCharacters"
import { builds as data } from "./gameBuilds"
import type { Artifact, SlotKey } from "./good"

export const MAIN_SLOTS = ["sands", "goblet", "circlet"] as const
export type MainSlot = (typeof MAIN_SLOTS)[number]

export type GearBuild = {
  id: string
  /** The player's name for it; empty for a build named by its sets. */
  name: string
  /** One set for four pieces, two for two and two; none for any. */
  sets: string[]
  /** The main stats each slot may have; none for any. */
  mains: Record<MainSlot, string[]>
  /**
   * What its pieces are picked by: the title of an entry of miao-plugin's, or BY_WEIGHTS. Left
   * out to follow the default.
   */
  entry?: string
  /** The most CRIT Rate on the panel that counts; left out for as much as counts in battle. */
  critCap?: number
  /** The least Energy Recharge on the panel; null for none, left out to follow the default. */
  erFloor?: number | null
}

/** Picks pieces by stat weights instead of an entry. */
export const BY_WEIGHTS = "weights"
export const CRIT_CAPS = [1, 100] as const
export const ER_FLOORS = [100, 400] as const

type Preset = {
  id: string
  set: string
  mains: Record<MainSlot, string[]>
  entry?: string
  erFloor?: number
  weights: Weights
  role?: string
}
const presets: Record<string, Preset[]> = data.gearPresets

const ELEMENT_DMG = [
  "pyro_dmg_",
  "hydro_dmg_",
  "anemo_dmg_",
  "electro_dmg_",
  "dendro_dmg_",
  "cryo_dmg_",
  "geo_dmg_",
  "physical_dmg_",
]
/** The main stats a slot can have. */
export const MAIN_OPTIONS: Record<MainSlot, readonly string[]> = {
  sands: ["atk_", "hp_", "def_", "eleMas", "enerRech_"],
  goblet: ["atk_", "hp_", "def_", "eleMas", ...ELEMENT_DMG],
  circlet: ["critRate_", "critDMG_", "atk_", "hp_", "def_", "eleMas", "heal_"],
}

/** The ways a character can be geared other than by a build of its own. */
export const CURRENT = "current"
export const ANY = "any"

/** How many tiers characters can be ranked in. */
export const TIER_COUNT = 5

export type GearData = {
  /**
   * By character key. A character with no list here has GGArtifact's builds for it; a list,
   * even an empty one, takes their place.
   */
  builds: Record<string, GearBuild[]>
  /** By character key: a build's id, CURRENT or ANY. A character left out is geared by its first build. */
  picked: Record<string, string>
  /** The player's own weights by character key, 0 to 100 by miao-plugin's stat name. */
  weights: Record<string, Weights>
  /**
   * Character keys by tier, the first tier picking first (gearTiers.ts has the order within
   * one). Characters in none follow, in their usual order.
   */
  tiers: string[][]
  /** The characters whose pieces stay as they are. */
  kept: string[]
}
export const EMPTY_GEAR: GearData = { builds: {}, picked: {}, weights: {}, tiers: [], kept: [] }

/** GGArtifact's builds for the character, in its order; none for one it has no build for. */
export function presetBuilds(characterKey: string): GearBuild[] {
  return presetsOf(characterKey).map(({ id, set, mains }) => ({ id, name: "", sets: [set], mains }))
}

const presetsOf = (characterKey: string) =>
  Object.hasOwn(presets, characterKey) ? (presets[characterKey] ?? []) : []

/** What tells a default build apart from another of the character's with the same set. */
export function presetRole({ id, sets }: Pick<GearBuild, "id" | "sets">): string | undefined {
  const preset = byId.get(id)
  return sets.length === 1 && sets[0] === preset?.set ? preset?.role : undefined
}
const byId = new Map(
  Object.values(presets).flatMap(list => list.map(preset => [preset.id, preset] as const)),
)

/** What a build's pieces are compared by, with the defaults it follows filled in. */
export type GearGoal = {
  /** An entry's title or BY_WEIGHTS; none for miao-plugin's own default. */
  entry?: string
  /** The default build's entry, for when the player's is not there any more. */
  fallback?: string
  critCap?: number
  erFloor?: number
  /** The default build's stat weights, for BY_WEIGHTS. */
  weights?: Weights
}

/**
 * What a build's pieces are compared by. What it leaves out is the default build's it was made
 * from, or the one's with the same set; none for a character without one.
 */
export function goalOf(characterKey: string, build: GearBuild | undefined): GearGoal {
  if (!build) return {}
  const defaults = presetsOf(characterKey)
  const same = ({ set }: Preset) => build.sets.length > 0 && build.sets.every(key => key === set)
  const preset = defaults.find(each => each.id === build.id && same(each)) ?? defaults.find(same)
  return {
    entry: build.entry ?? preset?.entry,
    fallback: preset?.entry,
    critCap: build.critCap,
    erFloor: build.erFloor === undefined ? preset?.erFloor : (build.erFloor ?? undefined),
    weights: preset?.weights,
  }
}

/** The character's builds: the player's when saved, else GGArtifact's. */
export function buildsOf(gear: GearData, characterKey: string): readonly GearBuild[] {
  return Object.hasOwn(gear.builds, characterKey)
    ? (gear.builds[characterKey] ?? [])
    : presetBuilds(characterKey)
}

/** The player's own weights for the character, if any. */
export function weightsOf(
  gear: Pick<GearData, "weights">,
  characterKey: string,
): Weights | undefined {
  return Object.hasOwn(gear.weights, characterKey) ? gear.weights[characterKey] : undefined
}

/** What a build asks of the five pieces. */
export type GearNeed = {
  /** Sets with how many pieces of each are worn at least: 4, or 2 and 2. */
  sets: readonly { key: string; count: number }[]
  /**
   * The main stats a slot should have; a slot left out, or with none, may have any. A slot with
   * no piece of these takes one of another main stat.
   */
  mains: Partial<Record<SlotKey, readonly string[]>>
}

export const NO_NEED: GearNeed = { sets: [], mains: {} }

export function buildNeed({ sets, mains }: GearBuild): GearNeed {
  const [first, second] = sets
  if (!first) return { sets: [], mains }
  // The same set twice is that set worn as four.
  if (!second || second === first) return { sets: [{ key: first, count: 4 }], mains }
  return {
    sets: [
      { key: first, count: 2 },
      { key: second, count: 2 },
    ],
    mains,
  }
}

/** The set effects the worn pieces give, to be kept: four pieces of a set, or two. */
export function wornNeed(worn: readonly Artifact[]): GearNeed {
  const counts = new Map<string, number>()
  for (const { setKey } of worn) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
  const sets = [...counts].flatMap(([key, count]) =>
    count >= 2 ? [{ key, count: count >= 4 ? 4 : 2 }] : [],
  )
  return { sets, mains: {} }
}

/** Whether the pieces give every set effect the need asks for. */
export function wearsSets(worn: readonly Artifact[], need: GearNeed) {
  return need.sets.every(
    ({ key, count }) => worn.filter(artifact => artifact.setKey === key).length >= count,
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter(item => typeof item === "string") : []

const within = (value: unknown, [low, high]: readonly [number, number]): value is number =>
  typeof value === "number" && value >= low && value <= high

/** The saved builds; anything malformed is dropped rather than failing the rest. */
export function parseGear(saved: unknown): GearData {
  if (!isRecord(saved)) return EMPTY_GEAR
  const builds: Record<string, GearBuild[]> = {}
  for (const [key, list] of Object.entries(isRecord(saved.builds) ? saved.builds : {})) {
    if (!Array.isArray(list)) continue
    builds[key] = list.flatMap(item => {
      if (!isRecord(item) || typeof item.id !== "string") return []
      const mains = isRecord(item.mains) ? item.mains : {}
      return [
        {
          id: item.id,
          name: typeof item.name === "string" ? item.name : "",
          sets: strings(item.sets).slice(0, 2),
          mains: {
            sands: strings(mains.sands),
            goblet: strings(mains.goblet),
            circlet: strings(mains.circlet),
          },
          ...(typeof item.entry === "string" && item.entry !== "" && { entry: item.entry }),
          ...(within(item.critCap, CRIT_CAPS) && { critCap: item.critCap }),
          ...((item.erFloor === null || within(item.erFloor, ER_FLOORS)) && {
            erFloor: item.erFloor,
          }),
        },
      ]
    })
  }
  const picked: Record<string, string> = {}
  for (const [key, value] of Object.entries(isRecord(saved.picked) ? saved.picked : {})) {
    if (typeof value === "string") picked[key] = value
  }
  const weights: Record<string, Weights> = {}
  for (const [key, value] of Object.entries(isRecord(saved.weights) ? saved.weights : {})) {
    if (!isRecord(value)) continue
    const own: Weights = {}
    for (const stat of WEIGHTED) {
      const weight = value[stat]
      if (typeof weight === "number" && weight > 0) own[stat] = Math.min(Math.round(weight), 100)
    }
    weights[key] = own
  }
  // A character is in one tier: the first it is found in.
  const ranked = new Set<string>()
  const tiers = (Array.isArray(saved.tiers) ? saved.tiers : []).slice(0, TIER_COUNT).map(tier =>
    strings(tier).filter(key => {
      if (ranked.has(key)) return false
      ranked.add(key)
      return true
    }),
  )
  return { builds, picked, weights, tiers, kept: strings(saved.kept) }
}
