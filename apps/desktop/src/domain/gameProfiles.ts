// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { text } from "@/i18n"
import type { Game, GameGear, GameProfile, GamePull } from "@/lib/backend/games"
import { formatDate, formatDateTime, formatTimeWithSeconds } from "@/lib/format"
import type { Upgrade } from "./discAnalysis"
import type { DiscPlan } from "./discPlans"
import { type DiscRating, scoreDiscs } from "./discScore"
import { entry, type GameItem, gameItem, rarity } from "./gameCatalog"

export const gameViews = ["overview", "characters", "weapons", "gear", "pulls"] as const
export type GameView = (typeof gameViews)[number]
export function gameView(param?: string): GameView {
  return gameViews.find(view => view === param) ?? "overview"
}

const t = text.games
function fromTable(table: Record<string, string>, key: string) {
  return Object.hasOwn(table, key) ? table[key] : undefined
}
export function bannerName(game: Game, banner: string) {
  return fromTable(t[game].banners, banner) ?? text.names.unknown(banner)
}

export function statName(key: string, percent = /[_%]$/.test(key), stats = t.stats) {
  if (/^\d+$/.test(key)) return text.names.unknown(key)
  const normalized = key
    .toLowerCase()
    .replace(/[%_\s]/g, "")
    .replace(/dmgboost$/, "dmg")
  if (normalized === "pen" && percent) return stats.penratio
  const name = fromTable(stats, normalized)
  if (!name) return key
  return ["hp", "atk", "def"].includes(normalized) && percent ? `${name}%` : name
}

export const relicSubs = [
  "hp",
  "atk",
  "def",
  "hp_",
  "atk_",
  "def_",
  "spd",
  "critrate_",
  "critdmg_",
  "effecthitrate_",
  "effectres_",
  "breakeffect_",
]
const base = ["hp", "atk", "def"]
export const relicMains: Record<string, string[]> = {
  Head: ["hp"],
  Hands: ["atk"],
  Body: [...base, "critrate", "critdmg", "effecthitrate", "outgoinghealingboost"],
  Feet: [...base, "spd"],
  PlanarSphere: [
    ...base,
    "physicaldmg",
    "firedmg",
    "icedmg",
    "lightningdmg",
    "winddmg",
    "quantumdmg",
    "imaginarydmg",
  ],
  LinkRope: [...base, "breakeffect", "energyregenerationrate"],
}
export const relicLabels: [string, string][] = [
  ...new Set(Object.values(relicMains).flat().concat("effectres")),
].map(key => [key, statName(key)])

export function relicSlot(slot: string) {
  return fromTable(t.hsrSlots, slot.replaceAll(" ", "")) ?? slot
}

type Field = { label: string; value: string }
type Card = {
  fields: Field[]
  notes?: string[]
  weapons?: GameItem[]
  owner?: GameItem
}

export type DisplayRow = GameItem & {
  strategy?: { upgrade?: Upgrade; decision?: "discard" | "outside" }
  rating?: DiscRating | null
  details: string[]
  locked?: boolean
  banner?: string
  slot?: string
  level?: number
  card?: Card
}

function cardRow(item: GameItem, card: Card): DisplayRow {
  return {
    ...item,
    card,
    details: [
      ...card.fields.map(f => `${f.label} ${f.value}`),
      ...(card.notes ?? []),
      ...(card.weapons ?? []).map(w => w.title),
      ...(card.owner ? [card.owner.title] : []),
    ],
  }
}

function owner(game: Game, key: string | null, unknown: boolean): GameItem {
  if (unknown) return { title: t.ownerUnknown }
  return key ? gameItem(game, "characters", key) : { title: t.free }
}
function gearRow(game: Game, item: GameGear): DisplayRow {
  const slot = game === "hsr" ? relicSlot(item.slot) : `${t.slot} ${item.slot}`
  // Star Rail main stats omit the percentage suffix even on a variable slot.
  const main =
    item.mainValue !== null
      ? valueStat(item.main, item.mainValue)
      : game === "hsr"
        ? statName(item.main, item.slot !== "Head" && item.slot !== "Hands")
        : statName(item.main)
  const subs = item.stats.map(stat => {
    if (game === "zzz" && item.mainValue === null) return `${statName(stat.key)} ×${stat.value}`
    return valueStat(stat.key, stat.value)
  })
  return {
    ...cardRow(gameItem(game, "sets", item.set, item.slot), {
      fields: [
        { label: slot, value: `+${item.level}` },
        { label: t.main, value: main },
      ],
      owner: owner(game, item.owner, item.ownerUnknown),
      notes: subs,
    }),
    slot,
    level: item.level,
    quality: rarity(game, item.rarity),
    locked: item.locked,
  }
}

function valueStat(key: string, value: number) {
  const unit = /[_%]$/.test(key) ? "%" : ""
  return `${statName(key, false)} ${value}${unit}`
}

export function pullRow(game: Game, row: GamePull): DisplayRow {
  const group = entry(game, "characters", row.item) ? "characters" : "weapons"
  const item = gameItem(game, group, row.item)
  return {
    ...item,
    quality: rarity(game, row.rank) ?? item.quality,
    details: [
      bannerName(game, row.banner),
      `${formatDate(row.time)} ${formatTimeWithSeconds(row.time)}`,
    ],
    banner: row.banner,
  }
}

export function gameRows(
  game: Game,
  profile: GameProfile,
  view: GameView,
  agent?: string,
  plans?: readonly DiscPlan[],
): DisplayRow[] {
  const { characters, weapons, gear } = profile.inventory
  const labels = t[game]
  switch (view) {
    case "characters":
      return characters.map(c => {
        const id = entry(game, "characters", c.key)?.id ?? c.key
        function equipped(item: { owner: string | null; ownerUnknown: boolean }) {
          return (
            !item.ownerUnknown &&
            item.owner !== null &&
            (entry(game, "characters", item.owner)?.id ?? item.owner) === id
          )
        }
        const fields = [{ label: t.level, value: String(c.level) }]
        if (c.rank !== null) fields.push({ label: labels.rank, value: String(c.rank) })
        if (c.ascension !== null) fields.push({ label: t.ascension, value: String(c.ascension) })
        const notes = []
        for (const [key, label] of Object.entries(labels.skills)) {
          const value = c.skills[key]
          if (value === undefined) continue
          const level = key === "core" && value > 0 && value <= 6 ? "ABCDEF"[value - 1] : value
          notes.push(`${label} ${level}`)
        }
        const count = gear.filter(equipped).length
        const known =
          profile.inventory.fullDiscs || (gear.length && !gear.some(g => g.ownerUnknown))
        fields.push({ label: labels.gear, value: known ? `${count}/6` : text.number.missing })
        return cardRow(gameItem(game, "characters", c.key), {
          fields,
          notes,
          weapons: weapons.filter(equipped).map(w => gameItem(game, "weapons", w.key)),
        })
      })
    case "weapons":
      return weapons.map(w => {
        const fields = [{ label: t.level, value: String(w.level) }]
        if (w.rank !== null) fields.push({ label: labels.refine, value: String(w.rank) })
        if (w.ascension !== null) fields.push({ label: t.ascension, value: String(w.ascension) })
        return {
          ...cardRow(gameItem(game, "weapons", w.key), {
            fields,
            owner: owner(game, w.owner, w.ownerUnknown),
          }),
          locked: w.locked,
        }
      })
    case "gear": {
      if (game !== "zzz") return gear.map(g => gearRow(game, g))
      const ratings = scoreDiscs(
        gear.map(g => ({
          ...g,
          set: entry(game, "sets", g.set)?.id ?? "",
          rarity: rarity(game, g.rarity) ?? "",
        })),
        agent,
        plans,
      )
      return gear.map((g, i) => ({ ...gearRow(game, g), rating: ratings[i] ?? null }))
    }
    case "pulls":
      return profile.pulls.map(p => pullRow(game, p))
    case "overview":
      return []
  }
}

export function importedAt(time: number | null) {
  return time === null ? t.noFile : formatDateTime(time)
}

const panelStats = {
  "111": t.stats.hp,
  "121": t.stats.atk,
  "131": t.stats.def,
  "122": t.stats.impact,
  "201": t.stats.critrate,
  "211": t.stats.critdmg,
  "231": t.stats.penratio,
  "232": t.stats.pen,
  "305": t.stats.enerregen,
  "312": t.stats.anomprof,
  "314": t.stats.anommas,
}

export function teamRow(member: GameProfile["inventory"]["team"][number]): DisplayRow {
  const details: string[] = []
  for (const [id, label] of Object.entries(panelStats)) {
    const value = member.stats[id]
    if (value === undefined) continue
    // Rates are in basis points, while Energy Regen is in hundredths.
    const percent = ["201", "211", "231"].includes(id)
    const total = percent || id === "305" ? value / 100 : value
    details.push(`${label} ${total}${percent ? "%" : ""}`)
  }
  return { ...gameItem("zzz", "characters", member.key), details }
}

export function gearMaxLevel(game: Game, quality: string | undefined) {
  if (game === "zzz")
    return quality === "S" ? 15 : quality === "A" ? 12 : quality === "B" ? 9 : undefined
  const rank = Number(quality?.replace("★", ""))
  return rank >= 2 && rank <= 5 ? rank * 3 : undefined
}

// Storage orders records newest first, breaking timestamp ties by numeric ID.
// An unclassified item before the last known hit makes the counter uncertain.
export function bannerStats(game: Game, pulls: GamePull[]) {
  const high = game === "hsr" ? 5 : 4
  const groups = new Map<
    string,
    { total: number; count: number; since: number; uncertain: boolean }
  >()
  for (const pull of pulls) {
    const group = groups.get(pull.banner) ?? { total: 0, count: 0, since: 0, uncertain: false }
    group.total++
    const rank =
      pull.rank ??
      entry(game, "characters", pull.item)?.rarity ??
      entry(game, "weapons", pull.item)?.rarity
    if (rank === high) group.count++
    else if (!group.count) {
      if (!rank || rank > high || rank < high - 2) group.uncertain = true
      group.since++
    }
    groups.set(pull.banner, group)
  }
  return groups
}
