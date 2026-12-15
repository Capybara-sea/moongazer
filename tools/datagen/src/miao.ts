// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { TRAVELER_ELEMENTS } from "./builds.ts"
import { download } from "./download.ts"
import { record } from "./tables.ts"

type Pin = { repo: string; commit: string }
/** miao-plugin's stat weights, 0 to 100, by its stat names; zero weights left out. */
type Weights = Record<string, number>
export type MarkRule = { base: { hp: number; atk: number; def: number }; weights?: Weights }

const DIR = "resources/meta-gs"
/** The id miao-plugin gives every Traveler. */
const TRAVELER_ID = 20000000
const STATS = new Set([
  "hp",
  "atk",
  "def",
  "cpct",
  "cdmg",
  "mastery",
  "dmg",
  "phy",
  "recharge",
  "heal",
])

/**
 * What miao-plugin scores a character's artifacts by, by GOOD key: its default stat weights and the
 * base HP, ATK and DEF it converts flat substats with. Its per-character rules are code, not data:
 * they are copied by hand in the app's artifactMarkCharacters.ts, to be compared again when the pin moves.
 */
export async function buildMarkRules(
  { repo, commit }: Pin,
  ids: Map<string, number>,
): Promise<Record<string, MarkRule>> {
  const weights = parseWeights(await download(repo, commit, `${DIR}/artifact/artis-mark.js`))
  const index = record(
    JSON.parse(await download(repo, commit, `${DIR}/character/data.json`)),
    "character/data.json",
  )
  const keys = new Map<number, string[]>()
  for (const [key, id] of ids) keys.set(id, [...(keys.get(id) ?? []), key])
  const rules: Record<string, MarkRule> = {}
  const unmatched: string[] = []
  for (const entry of Object.values(index)) {
    const { id, name } = record(entry, "character")
    if (typeof id !== "number" || typeof name !== "string") throw new Error("bad miao character")
    const targets =
      id === TRAVELER_ID
        ? Object.values(TRAVELER_ELEMENTS).map(element => `Traveler${element}`)
        : (keys.get(id) ?? [])
    if (targets.length === 0) {
      unmatched.push(name)
      continue
    }
    const data = record(
      JSON.parse(await download(repo, commit, `${DIR}/character/${name}/data.json`)),
      name,
    )
    const base = record(data.baseAttr, `${name} baseAttr`)
    const stat = (key: string) => {
      const value = base[key]
      if (typeof value !== "number") throw new Error(`no base ${key} for ${name}`)
      return value
    }
    for (const key of targets) {
      rules[key] = {
        base: { hp: stat("hp"), atk: stat("atk"), def: stat("def") },
        weights: weights.get(name),
      }
    }
  }
  if (unmatched.length > 0) console.log(`miao-plugin characters not in the game data: ${unmatched}`)
  return rules
}

/** `usefulAttr` of artis-mark.js: one line per character, `name: { key: weight, ... },`. */
function parseWeights(source: string): Map<string, Weights> {
  const weights = new Map<string, Weights>()
  for (const [, name, body] of source.matchAll(/^ {2}(\S+): \{([^}]*)\},?$/gm)) {
    if (name === undefined || body === undefined) continue
    const entry: Weights = {}
    for (const pair of body.split(",")) {
      const [key, value] = pair.split(":").map(part => part.trim())
      if (key === undefined || !STATS.has(key)) throw new Error(`unknown miao stat ${key}`)
      const weight = Number(value)
      if (!Number.isFinite(weight)) throw new Error(`bad miao weight for ${name}`)
      if (weight !== 0) entry[key] = weight
    }
    weights.set(name, entry)
  }
  if (weights.size < 100) throw new Error(`only ${weights.size} miao-plugin weight tables`)
  return weights
}
