// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { download } from "./download.ts"
import { record } from "./tables.ts"

type Pin = { repo: string; commit: string }
export type GearPreset = {
  id: string
  /** Worn as four pieces. */
  set: string
  mains: Record<"sands" | "goblet" | "circlet", string[]>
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
const SLOTS = [
  ["sands", "sandsWeights"],
  ["goblet", "gobletWeights"],
  ["circlet", "circletWeights"],
] as const

/** A key to match GGArtifact's snake-case ids with GOOD keys: `hu_tao` with HuTao. */
const loose = (key: string) => key.replace(/[^a-z0-9]/gi, "").toLowerCase()

/**
 * GGArtifact's builds for every character, by GOOD key: the four-piece ones it shows by default,
 * in its order, those of one set as one build with the main stats of each.
 * Its two-and-two builds name set bonuses, not sets, and are not taken.
 */
export async function buildGearPresets(
  { repo, commit }: Pin,
  characterKeys: string[],
  setKeys: string[],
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
    const same = list.find(preset => preset.set === set)
    if (!same) {
      list.push({ id: `gg-${id}`, set, mains })
      continue
    }
    for (const [slot] of SLOTS)
      same.mains[slot] = [...new Set([...same.mains[slot], ...mains[slot]])]
  }
  if (unmatched.size > 0) console.log(`GGArtifact keys not in the game data: ${[...unmatched]}`)
  return presets
}
