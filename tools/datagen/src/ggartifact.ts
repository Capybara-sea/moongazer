// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { download } from "./download.ts"
import { gearEntries, gearErFloors, gearRoles } from "./manual.ts"
import type { MarkRule } from "./miao.ts"
import { record } from "./tables.ts"

type Pin = { repo: string; commit: string }
export type GearPreset = {
  id: string
  /** Worn as four pieces. */
  set: string
  mains: Record<"sands" | "goblet" | "circlet", string[]>
  /**
   * What its pieces are picked by: the title of one of the character's miao-plugin entries, or
   * "weights" for its stat weights. Left out for miao-plugin's own default.
   */
  entry?: string
  /** The least Energy Recharge on the panel; none when left out. A reference value. */
  erFloor?: number
  /** Its stat weights, 0 to 100 by miao-plugin's stat name; zero weights left out. */
  weights: Record<string, number>
  /** What sets it apart from another build of the same set. */
  role?: string
}

const FILE =
  "src/config/presets/builds/[GGArtifact] \u5168\u89d2\u8272\u914d\u88c5 AllCharacterBuilds.json"
const STATS: Record<string, string> = {
  "atk%": "atk_",
  "hp%": "hp_",
  "def%": "def_",
  em: "eleMas",
  er: "enerRech_",
  cr: "critRate_",
  cd: "critDMG_",
  "heal%": "heal_",
  "pyro%": "pyro_dmg_",
  "hydro%": "hydro_dmg_",
  "anemo%": "anemo_dmg_",
  "electro%": "electro_dmg_",
  "dendro%": "dendro_dmg_",
  "cryo%": "cryo_dmg_",
  "geo%": "geo_dmg_",
  "phys%": "physical_dmg_",
}
const WEIGHTS: Record<string, string> = {
  "hp%": "hp",
  "atk%": "atk",
  "def%": "def",
  em: "mastery",
  cr: "cpct",
  cd: "cdmg",
}
const SLOTS = [
  ["sands", "sandsWeights"],
  ["goblet", "gobletWeights"],
  ["circlet", "circletWeights"],
] as const

/** A key to match GGArtifact's snake-case ids with GOOD keys: `hu_tao` with HuTao. */
const loose = (key: string) => key.replace(/[^a-z0-9]/gi, "").toLowerCase()

/**
 * GGArtifact's builds for every character, by GOOD key: the four-piece ones it shows by default,
 * in its order. Those of one set picked by the same entry and Energy Recharge are one build with
 * the main stats of each. Its two-and-two builds name set bonuses, not sets, and are not taken.
 */
export async function buildGearPresets(
  { repo, commit }: Pin,
  characterKeys: string[],
  setKeys: string[],
  from: { burstCosts: Record<string, number>; markRules: Record<string, MarkRule> },
): Promise<Record<string, GearPreset[]>> {
  const characters = new Map(characterKeys.map(key => [loose(key), key]))
  const sets = new Map(setKeys.map(key => [loose(key), key]))
  const file = record(JSON.parse(await download(repo, commit, FILE)), FILE)
  const builds = record(file.builds, FILE)
  const presets: Record<string, GearPreset[]> = {}
  const unmatched = new Set<string>()
  // In the order it lists each character's builds, the main one first.
  const ids = Object.values(record(file.characterBuilds, FILE)).flatMap(list =>
    Array.isArray(list) ? list.map(String) : [],
  )
  for (const id of ids) {
    const build = record(builds[id], id)
    if (build.visible !== true || build.composition !== "4pc") continue
    const character = characters.get(loose(String(build.characterId)))
    const set = sets.get(loose(String(build.artifactSet)))
    if (!character || !set) {
      unmatched.add(character ? String(build.artifactSet) : String(build.characterId))
      continue
    }
    const mains = Object.fromEntries(
      SLOTS.map(([slot, field]) => {
        const list = Array.isArray(build[field]) ? build[field] : []
        const keys = list.flatMap(item => {
          const { stat, weight } = record(item, `${id} ${field}`)
          const key = STATS[String(stat)]
          if (!key) throw new Error(`unknown GGArtifact stat ${String(stat)}`)
          return typeof weight === "number" && weight > 0 ? [key] : []
        })
        // A crit circlet serves a four-piece build either way, as GGArtifact counts it.
        const crit = ["critRate_", "critDMG_"]
        const all = keys.some(key => crit.includes(key)) ? [...keys, ...crit] : keys
        return [slot, [...new Set(all)]]
      }),
    ) as GearPreset["mains"]
    const list = presets[character] ?? []
    presets[character] = list
    const { entry, role } = { entry: gearEntries[id], role: gearRoles[id] }
    const erFloor = gearErFloors[id] ?? erFloorOf(build, mains, from, character)
    const same = list.find(
      preset => preset.set === set && preset.entry === entry && preset.erFloor === erFloor,
    )
    if (!same) {
      const weights = Object.fromEntries(
        Object.entries(WEIGHTS).flatMap(([stat, key]) => {
          const weight = weightOf(build, stat)
          return weight > 0 ? [[key, weight]] : []
        }),
      )
      list.push({ id: `gg-${id}`, set, mains, entry, erFloor, weights, role })
      continue
    }
    for (const [slot] of SLOTS)
      same.mains[slot] = [...new Set([...same.mains[slot], ...mains[slot]])]
  }
  const known = new Set(ids)
  const gone = [gearEntries, gearErFloors, gearRoles]
    .flatMap(table => Object.keys(table))
    .filter(id => !known.has(id) || builds[id] === undefined)
  if (gone.length > 0) throw new Error(`manual.ts names builds GGArtifact does not have: ${gone}`)
  if (unmatched.size > 0) console.log(`GGArtifact keys not in the game data: ${[...unmatched]}`)
  return presets
}

/** The weight a build gives a substat; 0 for one it does not list. */
function weightOf(build: Record<string, unknown>, stat: string) {
  const list = Array.isArray(build.substats) ? build.substats : []
  const weight = list.map(item => record(item, "substat")).find(item => item.stat === stat)?.weight
  return typeof weight === "number" ? weight : 0
}

/**
 * About how much Energy Recharge a build wants, from its Burst's cost: less for a character that
 * stays on the field, and less again when Energy Recharge is a minor stat of the build. A build
 * that does not list it still wants some when its sands or miao-plugin's weights ask for it. An
 * estimate, not checked in the game; gearErFloors has the exceptions.
 */
function erFloorOf(
  build: Record<string, unknown>,
  mains: GearPreset["mains"],
  { burstCosts, markRules }: Parameters<typeof buildGearPresets>[3],
  character: string,
) {
  const cost = burstCosts[character]
  if (cost === undefined) return undefined
  const base = cost >= 80 ? 180 : cost >= 70 ? 165 : cost >= 60 ? 150 : cost >= 50 ? 140 : 130
  const onField = Array.isArray(build.styles) && build.styles.includes("on-field") ? 20 : 0
  const weight = weightOf(build, "er")
  const miao = markRules[character]?.weights?.recharge ?? 0
  let floor = 0
  if (weight > 0) floor = base - onField - (weight <= 55 ? 15 : 0)
  else if (mains.sands.includes("enerRech_") || miao >= 75 || (cost >= 80 && miao >= 50)) {
    floor = base - onField - 30
  }
  return floor >= 110 ? floor : undefined
}
