// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Lang, lang, text } from "@/i18n"
import type { Game } from "@/lib/backend/games"

type Entry = { id: string; name: string; rarity?: number; icon?: string }
type Group = "characters" | "weapons" | "sets"
type Tables = Record<Game, Record<Group, Record<string, Entry>>>
async function catalog(language: Lang): Promise<Tables> {
  return (
    language === "en"
      ? await import("@/generated/en/games.json")
      : await import("@/generated/games.json")
  ).default
}
const tables = await catalog(lang)

export function entry(game: Game, group: Group, key: string) {
  const table = tables[game][group]
  return Object.hasOwn(table, key) ? table[key] : undefined
}

export function itemName(game: Game, group: Group, key: string) {
  return entry(game, group, key)?.name ?? text.names.unknown(key)
}

export function scanNames(game: Game, group: Group): [string, string][] {
  return Object.entries(tables[game][group])
    .filter(([key, item]) => key === item.id)
    .map(([key, item]) => [key, item.name])
}

export async function localizedScanNames(
  game: Game,
  group: Group,
  language: Lang,
): Promise<[string, string][]> {
  const names = scanNames(game, group)
  if (language === lang) return names
  const local = (await catalog(language))[game][group]
  // The icon references and the two OCR dictionaries must share the same indices.
  return names.map(([id]) => [id, local[id]?.name ?? ""])
}

export function rarity(game: Game, rank: number | string | null | undefined) {
  if (!rank) return undefined
  return game === "zzz"
    ? ({ 4: "S", 3: "A", 2: "B" }[Number(rank)] ?? String(rank))
    : `${String(rank)}★`
}

export type GameItem = {
  title: string
  icon?: string
  quality?: string
  portrait?: boolean
}

const slots = ["Head", "Hands", "Body", "Feet", "PlanarSphere", "LinkRope"]

// Only catalog entries can supply icon names, never the raw keys from imported files.
function iconName(game: Game, group: Group, item: Entry, slot?: string) {
  if (game === "zzz") {
    return item.icon && `Nanoka_zzz_${item.icon.replaceAll("&", "_amp_")}`
  }
  if (group === "characters") return `Nanoka_avatar_${item.id}`
  if (group === "weapons") return `Nanoka_cone_${item.id}`
  const index = slots.indexOf(slot?.replaceAll(" ", "") ?? "")
  // Only Planar Ornaments (3xx) have the sphere and rope slots.
  if (index < 0 || item.id.startsWith("3") !== index >= 4) return undefined
  return `Nanoka_relic_${item.id}_${index + 1}`
}

export function gameItem(game: Game, group: Group, key: string, slot?: string): GameItem {
  const item = entry(game, group, key)
  return {
    title: item?.name ?? text.names.unknown(key),
    icon: item && iconName(game, group, item, slot),
    quality: rarity(game, item?.rarity),
    portrait: group === "characters",
  }
}

export function gameIcons() {
  const icons: string[] = []
  for (const game of ["hsr", "zzz"] as const) {
    icons.push(`Nanoka_banner_${game}`)
    for (const group of ["characters", "weapons", "sets"] as const) {
      for (const [key, item] of Object.entries(tables[game][group])) {
        if (key !== item.id) continue
        const pieces = game === "hsr" && group === "sets" ? slots : [undefined]
        for (const slot of pieces) {
          const icon = iconName(game, group, item, slot)
          if (icon) icons.push(icon)
        }
      }
    }
  }
  return icons
}
