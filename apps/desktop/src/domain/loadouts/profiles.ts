// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { names } from "@/domain/gameData"
import type { Artifact, SlotKey } from "@/domain/good"
import { list, num, record, str } from "@/domain/json"
import { characterData } from "@/domain/names"
import type { Favorites } from "./roster"

export const SUBSTATS = [
  "critRate_",
  "critDMG_",
  "atk_",
  "hp_",
  "def_",
  "eleMas",
  "enerRech_",
  "atk",
  "hp",
  "def",
] as const
export type Weights = Record<string, number>
export const MAIN_KEYS = ["sands", "goblet", "circlet"] as const
export type MainSlot = (typeof MAIN_KEYS)[number]
export const MAINS: Record<MainSlot, string[]> = {
  sands: ["atk_", "hp_", "def_", "eleMas", "enerRech_"],
  goblet: [
    "atk_",
    "hp_",
    "def_",
    "eleMas",
    "pyro_dmg_",
    "hydro_dmg_",
    "cryo_dmg_",
    "electro_dmg_",
    "anemo_dmg_",
    "geo_dmg_",
    "dendro_dmg_",
    "physical_dmg_",
  ],
  circlet: ["critRate_", "critDMG_", "heal_", "atk_", "hp_", "def_", "eleMas"],
}

type Preset = {
  id: string
  rotations: string[]
  sets: string[]
  weapons: string[]
  teammates: string[]
  mains: Record<MainSlot, string>
  weights: Weights
}
type Catalog = { profiles: Record<string, Preset>; weaponIds: Record<string, string> }
const generated = import.meta.glob<Catalog>("/src/generated/loadouts/catalog.json", {
  eager: true,
  import: "default",
})
export const catalog = Object.values(generated)[0]
export function presetFor(key: string) {
  return catalog && Object.hasOwn(catalog.profiles, key) ? catalog.profiles[key] : undefined
}

export type Preferences = {
  rotation?: string
  /** A single four-piece set, two two-piece sets, or no set constraint. */
  sets: string[]
  /** An empty field accepts any main stat for this slot. */
  mains: Record<MainSlot, string>
  weights: Weights
}
export type Profile = Preferences & { key: string }
export type Settings = {
  overrides: Record<string, Preferences>
  team: string[]
  pinned?: string
  favorites?: Favorites
}

export function defaultProfile(key: string): Profile {
  const preset = presetFor(key)
  return {
    key,
    sets: preset?.sets.slice(0, 1) ?? [],
    mains: { sands: "", goblet: "", circlet: "" },
    weights: preset?.weights ?? { critRate_: 100, critDMG_: 100 },
  }
}

export function profileFor(key: string, settings: Settings): Profile {
  return { ...defaultProfile(key), ...settings.overrides[key], key }
}

export function mainFor(slot: SlotKey, profile: Preferences) {
  return slot === "flower" ? "hp" : slot === "plume" ? "atk" : profile.mains[slot]
}
export function matchesMain(piece: Artifact, profile: Preferences) {
  const main = mainFor(piece.slotKey, profile)
  return !main || piece.mainStatKey === main
}

export function alternateMain(
  piece: Artifact,
  { mains, weights }: Pick<Preferences, "mains" | "weights">,
  element?: string,
) {
  if (piece.slotKey === "circlet") {
    const crit = ["critRate_", "critDMG_"]
    return (
      crit.includes(mains.circlet) &&
      crit.includes(piece.mainStatKey) &&
      piece.mainStatKey !== mains.circlet &&
      crit.every(stat => (weights[stat] ?? 0) > 0)
    )
  }
  if (piece.slotKey !== "goblet" || !element) return false
  const elemental = `${element}_dmg_`
  return (
    (mains.goblet === "atk_" && piece.mainStatKey === elemental) ||
    (mains.goblet === elemental && piece.mainStatKey === "atk_" && (weights.atk_ ?? 0) > 0)
  )
}

// The rotation can value a main stat directly. A substat score cannot, so
// prefer suitable mains for assignment and avoid spending materials on fillers.
export function scoreMain(piece: Artifact, profile: Profile) {
  if (!matchesMain(piece, profile)) return "excluded"
  const slot = piece.slotKey
  if (slot === "flower" || slot === "plume" || profile.mains[slot]) return "preferred"
  const preset = presetFor(profile.key)
  if (!preset || piece.mainStatKey === preset.mains[slot]) return "preferred"
  const element = slot === "goblet" ? characterData(profile.key).element : undefined
  return alternateMain(piece, { mains: preset.mains, weights: profile.weights }, element)
    ? "alternate"
    : "fallback"
}

export function suitableMain(piece: Artifact, profile: Profile) {
  const fit = scoreMain(piece, profile)
  return fit === "preferred" || fit === "alternate"
}

function keysOf(items: unknown, table: object, limit: number): string[] {
  const result = new Set<string>()
  for (const entry of list(items) ?? []) {
    if (typeof entry === "string" && Object.hasOwn(table, entry)) result.add(entry)
    if (result.size === limit) break
  }
  return [...result]
}

export function readSettings(value: unknown): Settings {
  const raw = record(value)
  const overrides: Record<string, Preferences> = {}
  for (const [key, item] of Object.entries(record(raw?.overrides) ?? {})) {
    const spec = record(item)
    if (!spec || !Object.hasOwn(names.characters, key)) continue
    const mains = { ...defaultProfile(key).mains }
    for (const slot of MAIN_KEYS) {
      const stat = str(record(spec.mains)?.[slot])
      if (stat === "" || (stat && MAINS[slot].includes(stat))) mains[slot] = stat
    }
    const weights: Weights = {}
    for (const stat of SUBSTATS) {
      const weight = num(record(spec.weights)?.[stat])
      if (weight !== undefined && weight > 0 && weight <= 100) weights[stat] = Math.round(weight)
    }
    const rotation = str(spec.rotation)
    overrides[key] = {
      sets: keysOf(spec.sets, names.artifactSets, 2),
      mains,
      weights,
      rotation: rotation && presetFor(key)?.rotations?.includes(rotation) ? rotation : undefined,
    }
  }
  const favorites: Favorites = {}
  for (const [key, tier] of Object.entries(record(raw?.favorites) ?? {})) {
    if (Object.hasOwn(names.characters, key) && (tier === "liked" || tier === "favorite")) {
      favorites[key] = tier
    }
  }
  const pinned = str(raw?.pinned)
  return {
    overrides,
    favorites,
    team: keysOf(raw?.team, names.characters, 4),
    pinned: pinned && Object.hasOwn(names.characters, pinned) ? pinned : undefined,
  }
}
