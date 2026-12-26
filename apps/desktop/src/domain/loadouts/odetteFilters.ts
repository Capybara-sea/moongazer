// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { artifactIcon } from "@/domain/names"

export const BUFF_KEYS = [
  "atk_",
  "atk",
  "critRate_",
  "critDMG_",
  "eleMas",
  "enerRech_",
  "cryo_dmg_",
  "allDmg",
  "stellarDmg",
] as const
export type BuffKey = (typeof BUFF_KEYS)[number]
/** Percentages use displayed units. Flat ATK and mastery are absolute amounts. */
export type Buffs = Partial<Record<BuffKey, number>>
export type OdetteFilters = { sets: string[]; minRecharge: number; buffs: Buffs }
export const DEFAULT_ODETTE_FILTERS: OdetteFilters = { sets: [], minRecharge: 100, buffs: {} }

export function requiredBonuses(sets: string[]) {
  if (sets.length > 2 || new Set(sets).size !== sets.length) return
  const ids: string[] = []
  for (const key of sets) {
    const id = artifactIcon(key, "flower")?.split("_")[2]
    if (!id) return
    ids.push(`2${id}0`)
    if (sets.length === 1) ids.push(`2${id}1`)
  }
  return ids
}
