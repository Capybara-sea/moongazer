// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type Lang, lang, textFor } from "@/i18n"
import {
  type DiscPanel,
  type DiscStat,
  type DiscVocabulary,
  readDiscPanel,
} from "@/lib/backend/discPanel"
import type { GameGear } from "@/lib/backend/games"
import { BackendError } from "@/lib/backend/shared"
import { discMains, discStatKey, discValues } from "./discScore"
import { entry, localizedScanNames, rarity } from "./gameCatalog"
import { gearMaxLevel, statName } from "./gameProfiles"

export async function discVocabulary(language: Lang, icons: number[][]): Promise<DiscVocabulary> {
  const games = textFor(language).games
  const keys = new Set([...Object.values(discMains).flat(), "pen"])
  const labels: [string, string][] = []
  for (const key of keys) {
    if (["atk_", "hp_", "def_"].includes(key)) continue
    labels.push([key.replace(/_$/, ""), statName(key, key.endsWith("_"), games.stats)])
  }
  for (const [key, label] of Object.entries(games.discLabels)) labels.push([key, label])
  return {
    agents: await localizedScanNames("zzz", "characters", language),
    sets: await localizedScanNames("zzz", "sets", language),
    labels,
    icons,
  }
}

// A wheel and four numbers can be read even with the wrong language pack.
// Only names tell us which dictionary to keep for subsequent frames.
export function discScanner(icons: number[][], initial = lang) {
  const dictionaries: Partial<Record<Lang, DiscVocabulary>> = {}
  let language = initial
  let confirmed = false
  let unavailable: Lang | undefined
  return async function scan(delayMs = 0): Promise<DiscPanel | null> {
    const other = language === "en" ? "zh" : "en"
    const words = dictionaries[language] ?? (await discVocabulary(language, icons))
    dictionaries[language] = words
    let panel: DiscPanel | null
    try {
      panel = await readDiscPanel(words, language, delayMs)
    } catch (error) {
      if (!(error instanceof BackendError && error.kind === "ocr") || unavailable === other)
        throw error
      unavailable = language
      language = other
      return null
    }
    if (!panel) return null
    if (panel.set || panel.agent || panel.bonuses.length) {
      confirmed = true
    } else if (!confirmed && unavailable !== other) {
      language = other
    }
    return panel
  }
}

export function catalogDisc(piece: GameGear): GameGear {
  const owner = piece.owner && entry("zzz", "characters", piece.owner)?.id
  return {
    ...piece,
    set: entry("zzz", "sets", piece.set)?.id ?? "",
    main: discStatKey(piece.main),
    rarity: rarity("zzz", piece.rarity) ?? "",
    owner: piece.ownerUnknown ? null : owner || null,
    ownerUnknown: piece.ownerUnknown || (piece.owner !== null && !owner),
  }
}

export type DiscFocus = {
  view: DiscPanel["view"]
  agent?: string
  source?: "name" | "wheel" | "equipped" | "bonuses"
  index?: number
  status:
    | "waiting"
    | "missingSet"
    | "missingSlot"
    | "incomplete"
    | "absent"
    | "ambiguous"
    | "conflict"
    | "matched"
  action: DiscPanel["action"]
  slot?: string
  set?: string
}

function compatible(stat: DiscStat, key: string, value: number | null) {
  return (
    (stat.key === undefined || key === stat.key) &&
    stat.percent === key.endsWith("_") &&
    (value === null || Math.abs(stat.value - value) < 0.01)
  )
}

function matches(panel: DiscPanel, disc: GameGear) {
  if (
    disc.set !== panel.set ||
    disc.slot !== panel.slot ||
    (panel.level !== undefined && disc.level !== panel.level) ||
    (panel.cap !== undefined && gearMaxLevel("zzz", disc.rarity) !== panel.cap) ||
    !panel.main ||
    !compatible(panel.main, disc.main, disc.mainValue) ||
    disc.stats.length < panel.stats.length
  )
    return false
  const left = discValues(disc)
  // Reserve labelled rows first. DEF% and CRIT DMG can have identical numeric
  // values and each visible row must consume a different substat.
  for (const stat of panel.stats.toSorted((a, b) => Number(!!b.key) - Number(!!a.key))) {
    const at = left.findIndex(({ key, value }) => compatible(stat, key, value))
    if (at < 0) return false
    left.splice(at, 1)
  }
  return true
}

function selected(panel: DiscPanel, gear: GameGear[]): Pick<DiscFocus, "index" | "status"> {
  if (!panel.set) return { status: "missingSet" }
  if (!panel.slot) return { status: "missingSlot" }
  if (
    !panel.main ||
    panel.stats.length < 3 ||
    (panel.stats.length < 4 &&
      (panel.level === undefined ||
        (!panel.main.key && discMains[panel.slot]?.length !== 1) ||
        panel.stats.some(s => !s.key))) ||
    (panel.cap === undefined && panel.level === undefined)
  )
    return { status: "incomplete" }
  let index: number | undefined
  for (const [i, disc] of gear.entries()) {
    if (!matches(panel, disc)) continue
    // A compatible fourth line may have been missed by OCR. Count supersets
    // as competitors even if the three-line item was found first.
    if (index !== undefined) return { status: "ambiguous" }
    index = i
  }
  if (index === undefined) return { status: "absent" }
  if (gear[index]?.stats.length !== panel.stats.length) return { status: "incomplete" }
  return { index, status: "matched" }
}

export function discReader(gear: GameGear[]) {
  const builds = new Map<string, GameGear[]>()
  for (const piece of gear) {
    if (!piece.owner || piece.ownerUnknown) continue
    const build = builds.get(piece.owner) ?? []
    build.push(piece)
    builds.set(piece.owner, build)
  }
  let previous: DiscFocus | undefined
  function resolve(panel: DiscPanel): DiscFocus {
    const focus: DiscFocus = { view: panel.view, action: panel.action, status: "waiting" }
    if (panel.view === "unknown") return focus
    if (panel.view === "agent") return { ...focus, agent: panel.agent, source: "name" }
    if (panel.view === "disc")
      Object.assign(focus, selected(panel, gear), { slot: panel.slot, set: panel.set })
    const recognized = panel.wheel.filter(Boolean).length
    const strongWheel = recognized >= 4
    const bonuses = panel.view === "equipment" ? panel.bonuses : []
    const candidates = [...builds].filter(
      ([, pieces]) =>
        panel.wheel.every(
          (set, i) => !set || pieces.some(d => d.slot === String(i + 1) && d.set === set),
        ) && bonuses.every(set => pieces.filter(d => d.set === set).length >= 2),
    )
    const disc = focus.index === undefined ? undefined : gear[focus.index]
    // Only the single-slot Unequip button ties a selected item to this Agent.
    // A portrait alone may belong to another Agent in the candidate list.
    if (panel.action === "equipped" && disc && !disc.ownerUnknown) {
      if (!disc.owner || !candidates.some(([agent]) => agent === disc.owner))
        return { ...focus, status: "conflict", index: undefined }
      return { ...focus, agent: disc.owner, source: "equipped" }
    }
    if ((strongWheel || new Set(bonuses).size >= 2) && candidates.length === 1) {
      const agent = candidates[0]?.[0]
      if (panel.action === "candidate" && agent && disc?.owner === agent)
        return { ...focus, status: "conflict", index: undefined }
      return { ...focus, agent, source: strongWheel ? "wheel" : "bonuses" }
    }
    return focus
  }

  function observe(panel: DiscPanel | null) {
    const next = panel && resolve(panel)
    const stable =
      next &&
      previous &&
      next.view === previous.view &&
      next.agent === previous.agent &&
      next.index === previous.index &&
      next.status === previous.status &&
      next.action === previous.action &&
      next.slot === previous.slot &&
      next.set === previous.set
    previous = next ?? undefined
    if (!next || next.view === "unknown") return undefined
    if (stable) return next
    return { view: next.view, action: next.action, status: "waiting" } satisfies DiscFocus
  }
  return { resolve, observe }
}
