// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { mainStatValue, wielderKey } from "@/domain/builds"
import { builds } from "@/domain/gameBuilds"
import { type Artifact, type Character, SLOTS, type SlotKey, type Weapon } from "@/domain/good"
import { artifactIcon } from "@/domain/names"
import { exactSubstats, rollHistory } from "@/domain/rolls"
import { combine, type DamageSearch, type Part, type searchDamage } from "./damageSearch"
import type { DiscardReport } from "./discard"
import type { EnhancementInput } from "./enhancement"
import {
  type Buffs,
  DEFAULT_ODETTE_FILTERS,
  type OdetteFilters,
  requiredBonuses,
} from "./odetteFilters"
import type { OdetteSearch, RotationModel, searchOdette } from "./odetteSearch"
import { canUse, type Search } from "./optimize"
import { catalog, matchesMain, type Profile, presetFor, type Weights } from "./profiles"

const PROPS: Record<string, string> = {
  hp: "HP",
  hp_: "HP_PERCENT",
  atk: "ATTACK",
  atk_: "ATTACK_PERCENT",
  def: "DEFENSE",
  def_: "DEFENSE_PERCENT",
  critRate_: "CRITICAL",
  critDMG_: "CRITICAL_HURT",
  eleMas: "ELEMENT_MASTERY",
  enerRech_: "CHARGE_EFFICIENCY",
  pyro_dmg_: "FIRE_ADD_HURT",
  hydro_dmg_: "WATER_ADD_HURT",
  cryo_dmg_: "ICE_ADD_HURT",
  electro_dmg_: "ELEC_ADD_HURT",
  anemo_dmg_: "WIND_ADD_HURT",
  dendro_dmg_: "GRASS_ADD_HURT",
  geo_dmg_: "ROCK_ADD_HURT",
  physical_dmg_: "PHYSICAL_ADD_HURT",
  heal_: "HEAL_ADD",
}
const CODES: Record<string, number> = {
  hp: 2,
  hp_: 3,
  atk: 5,
  atk_: 6,
  def: 8,
  def_: 9,
  critRate_: 20,
  critDMG_: 22,
  enerRech_: 23,
  eleMas: 24,
}
const POSITION: Record<SlotKey, string> = {
  flower: "BRACER",
  plume: "NECKLACE",
  sands: "SHOES",
  goblet: "RING",
  circlet: "DRESS",
}
function prop(key: string) {
  return `FIGHT_PROP_${PROPS[key]}`
}
export function goodKey(name: string) {
  return Object.keys(PROPS).find(key => prop(key) === name)
}
export function ysinWeights(weights: Weights) {
  return Object.fromEntries(
    Object.entries(weights)
      .filter(([key]) => PROPS[key])
      .map(([key, value]) => [prop(key), value]),
  )
}

const tierValues: Record<string, number[]> = builds.substatRolls["5"]

/** Only genuine ordered rolls are eligible for rerolling. The fourth line of a
 * three-line start can already be visible before +4. */
function ordered(piece: Artifact) {
  const history = rollHistory(piece)
  if (!history || piece.rarity !== 5 || history.some(line => !line.length)) return
  if (piece.level < 0 || piece.level > 20 || !Number.isInteger(piece.level)) return
  for (const [index, line] of history.entries()) {
    const stat = piece.substats[index]
    if (!stat || stat.key === piece.mainStatKey) return
    const sum = line.reduce((total, roll) => total + (roll.value ?? Number.NaN), 0)
    if (!Number.isFinite(sum) || Math.abs(sum - stat.value) > (stat.key.endsWith("_") ? 0.06 : 0.6))
      return
  }
  const rolls = history
    .flatMap((line, i) => {
      const key = piece.substats[i]?.key
      const code = key && CODES[key]
      return code
        ? line.map(roll => ({ id: 501000 + code * 10 + roll.tier, level: roll.level }))
        : []
    })
    .sort((a, b) => a.level - b.level)
  if (rolls.length * 2 !== piece.rolls?.length) return
  if (piece.totalRolls !== undefined && piece.totalRolls !== rolls.length) return
  const initial = rolls.length - Math.floor(piece.level / 4)
  if (initial !== 3 && initial !== 4) return
  const ids = rolls.map(roll => roll.id)
  if (ids.length === 3) {
    const last = piece.unactivatedSubstats[0]
    if (!last || last.key === piece.mainStatKey || piece.unactivatedSubstats.length !== 1) return
    const tier = tierValues[last.key]?.findIndex(
      value => Math.abs(value - last.value) <= (last.key.endsWith("_") ? 0.06 : 0.6),
    )
    const code = CODES[last.key]
    if (!code || tier === undefined || tier < 0) return
    ids.push(501000 + code * 10 + tier + 1)
  }
  if (new Set(ids.slice(0, 4).map(id => Math.floor(id / 10))).size !== 4) return
  return { ids, length: initial + 5 }
}

export function ysinPiece(piece: Artifact) {
  const rolls = ordered(piece)
  const subStats: Weights = {}
  for (const { key, value } of exactSubstats(piece)) if (PROPS[key]) subStats[prop(key)] = value
  return {
    pos: `EQUIP_${POSITION[piece.slotKey]}`,
    mainStat: { type: prop(piece.mainStatKey) },
    subStats,
    appendPropIdList: rolls?.ids ?? [],
    finalLength: rolls?.length,
    complete: piece.level === 20 && piece.rarity === 5,
  }
}

function part(piece: Artifact): Part | undefined {
  const { slotKey, mainStatKey } = piece
  const set = artifactIcon(piece.setKey, slotKey)?.split("_")[2]
  const value = mainStatValue(piece.rarity, mainStatKey, piece.level)
  if (!set || !PROPS[mainStatKey] || value === undefined) return
  const main = {
    type: prop(mainStatKey),
    value: mainStatKey.endsWith("_") ? value / 100 : value,
  }
  const subs: Weights = {}
  for (const stat of exactSubstats(piece)) {
    if (!PROPS[stat.key]) return
    subs[prop(stat.key)] = stat.value
  }
  return { slot: slotKey, set, main, subs }
}

function damageBase(character: Character, weapon?: Weapon, rotation?: string, buffs?: Buffs) {
  if (buffs && Object.values(buffs).some(n => !Number.isFinite(n) || n < 0)) return
  const avatarId = presetFor(character.key)?.id
  const itemId = weapon && catalog?.weaponIds[weapon.key]
  if (!avatarId || !weapon || !itemId || !character.level || !weapon.level) return
  const { level, ascension, constellation, talent } = character
  return {
    avatarId,
    rotation,
    ...(buffs && { buffs }),
    level,
    ascension,
    constellation,
    talent,
    weapon: {
      itemId,
      level: weapon.level,
      ascension: weapon.ascension,
      refinement: weapon.refinement,
    },
  }
}

export function damageInput(
  character: Character,
  weapon: Weapon | undefined,
  pieces: readonly Artifact[],
  rotation?: string,
  buffs?: Buffs,
) {
  const base = damageBase(character, weapon, rotation, buffs)
  if (!base || pieces.length !== 5 || new Set(pieces.map(p => p.slotKey)).size !== 5) return
  const parts = pieces.map(part).filter(p => !!p)
  if (parts.length !== 5) return
  return { ...base, artifactData: combine(parts) }
}

export function odetteCandidates(
  character: Character,
  weapon: Weapon | undefined,
  inventory: readonly Artifact[],
  filters: OdetteFilters = DEFAULT_ODETTE_FILTERS,
): OdetteSearch | undefined {
  const { sets, minRecharge, buffs } = filters
  const bonuses = requiredBonuses(sets)
  if (!bonuses || !Number.isFinite(minRecharge) || minRecharge < 100) return
  const base = damageBase(character, weapon, undefined, buffs)
  if (character.key !== "Odette" || !base) return
  const slots: OdetteSearch["slots"] = SLOTS.map(() => [])
  for (const [index, piece] of inventory.entries()) {
    if (piece.rarity !== 5 || piece.level !== 20) continue
    const stats = part(piece)
    const slot = slots[SLOTS.indexOf(piece.slotKey)]
    // Skipping an unknown set or stat could hide the winning combination.
    if (!stats || !slot) return
    slot.push({ ...stats, index })
  }
  return { kind: "odette", base, slots, requiredBonuses: bonuses, minRecharge }
}

export function damageCandidates(
  character: Character,
  weapon: Weapon | undefined,
  inventory: Artifact[],
  profile: Profile,
  options: Search,
): DamageSearch | undefined {
  const base = damageBase(character, weapon, profile.rotation)
  if (!base) return
  const owner = wielderKey(profile.key)
  const owners = new Set([owner])
  const preset = presetFor(profile.key)
  const slots: DamageSearch["slots"] = SLOTS.map(() => [])
  let skipped = 0
  for (const [index, piece] of inventory.entries()) {
    if (!canUse(piece, owners, options) || !matchesMain(piece, profile)) continue
    const stats = part(piece)
    const slot = slots[SLOTS.indexOf(piece.slotKey)]
    if (!stats || !slot) {
      skipped++
      continue
    }
    // The preset and worn pieces only determine where the search starts.
    const preferred =
      piece.slotKey !== "flower" &&
      piece.slotKey !== "plume" &&
      piece.mainStatKey === preset?.mains[piece.slotKey]
    slot.push({
      ...stats,
      index,
      group: profile.sets.indexOf(piece.setKey),
      worn: piece.location === owner,
      preferred,
    })
  }
  for (const slot of slots) {
    slot.sort(
      (a, b) => Number(b.worn) - Number(a.worn) || Number(b.preferred) - Number(a.preferred),
    )
  }
  return { kind: "search", base, slots, required: profile.sets.length, skipped }
}

export type YsinPiece = ReturnType<typeof ysinPiece>
export type FarmingRarity = { slots: (number | null)[]; total: number | null }
export type DamageInput = NonNullable<ReturnType<typeof damageInput>>
type DamageResult = { expected: number; attack: number; recharge: number; rotation: string }
export type Reroll = { expected: number; chance: number; gain: number; selected: string[] }
export type Engine = {
  rarityTables: () => (
    piece: YsinPiece,
    weights: Weights,
  ) => { score: number; draws: number }[] | undefined
  score: (piece: YsinPiece, weights: Weights) => number
  rarity: (piece: YsinPiece, weights: Weights) => number | null
  finalRarity: (piece: YsinPiece, weights: Weights) => number | null
  buildRarity: (pieces: YsinPiece[], weights: Weights) => number | null
  farmingRarity: (pieces: (YsinPiece | null)[], weights: Weights) => FarmingRarity
  reroll: (piece: YsinPiece, weights: Weights, guarantee: number) => Reroll | null
  odetteModel: (base: OdetteSearch["base"], activeSetIds: string[]) => Promise<RotationModel | null>
  damage: (build: DamageInput) => Promise<number | null>
  evaluate: (build: DamageInput) => Promise<DamageResult | null>
}

export type Study =
  | { kind: "salvage"; data: EnhancementInput }
  | OdetteSearch
  | DamageSearch
  | { kind: "buildRarity"; groups: YsinPiece[][]; weights: Weights }
  | { kind: "farming"; pieces: (YsinPiece | null)[]; weights: Weights }
  | { kind: "damage"; builds: DamageInput[] }
  | { kind: "rarity"; piece: YsinPiece; weights: Weights[] }
  | { kind: "reroll"; piece: YsinPiece; weights: Weights }
export type Analysis =
  | { kind: "salvage"; report: DiscardReport }
  | ({ kind: "odette" } & NonNullable<Awaited<ReturnType<typeof searchOdette>>>)
  | { kind: "buildRarity"; values: (number | null)[] }
  | ({ kind: "farming" } & FarmingRarity)
  | ({ kind: "search" } & Awaited<ReturnType<typeof searchDamage>>)
  | { kind: "damage"; values: (DamageResult | null)[]; rotation?: string }
  | { kind: "rarity"; values: { seed: number | null; final: number | null }[] }
  | { kind: "reroll"; values: (Reroll | null)[] }
  | { kind: "failed" }
