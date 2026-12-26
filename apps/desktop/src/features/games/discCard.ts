// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { DiscAnalysis } from "@/domain/discAnalysis"
import { discPlans } from "@/domain/discPlans"
import { defaultSettings, policyFor } from "@/domain/discPolicy"
import type { DiscFocus } from "@/domain/discRecognition"
import { discValues, rateDisc } from "@/domain/discScore"
import { itemName } from "@/domain/gameCatalog"
import { statName } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import type { OverlayCard } from "@/lib/backend/enhancement"
import type { GameGear } from "@/lib/backend/games"
import { discHints, rosterFarming } from "./discAdvice"

const t = text.games
function agentName(key: string) {
  return itemName("zzz", "characters", key)
}

export function discSummary(gear: GameGear[], analysis?: DiscAnalysis | null): OverlayCard {
  const count = Object.keys(analysis?.agents ?? {}).length
  return {
    target: "zzz",
    live: false,
    matched: false,
    title: t.overlayTitle,
    scope: t.overlayScope,
    headline: t.overlayHeadline,
    main: t.discs.amount(gear.length),
    rosterFarming: rosterFarming(analysis),
    stats: analysis
      ? [analysis.complete ? t.discs.totals(analysis.discard.length) : t.discs.partial]
      : [analysis === null ? t.discs.analysisError : t.discs.analysis],
    current: "",
    expected: "",
    chance: "",
    gain: "",
    reference: analysis ? t.discs.coverage(analysis.all.slots, count * 6) : "",
    note: t.overlayNote,
  }
}

export function discCard(
  gear: GameGear[],
  focus: DiscFocus,
  analysis?: DiscAnalysis | null,
): OverlayCard {
  const agent = focus.agent && agentName(focus.agent)
  const source = agent && focus.source ? t.overlaySource[focus.source] : ""
  const disc = focus.index === undefined ? undefined : gear[focus.index]
  const card: OverlayCard = {
    target: "zzz",
    current: "",
    expected: "",
    chance: "",
    gain: "",
    live: true,
    matched: !!disc,
    title: agent || t.overlayAgent,
    scope: source || t.overlayTitle,
    headline: focus.view === "disc" ? t.overlayAction[focus.action] : t.overlayGear,
    main: focus.view === "disc" ? t.overlayStatus[focus.status] : t.overlaySelect,
    stats: [],
    reference: "",
    note: agent ? "" : t.overlayHint,
    rosterFarming: rosterFarming(analysis),
    discAdvice:
      analysis && (focus.agent || disc)
        ? discHints(gear, analysis, focus.agent, focus.index)
        : undefined,
  }
  if (!disc) {
    if (focus.view === "disc" && focus.set && focus.slot)
      card.headline = `${itemName("zzz", "sets", focus.set)} [${focus.slot}]`
    if (focus.agent && focus.view !== "disc") {
      const sets = new Map<string, number>()
      for (const item of gear) {
        if (item.owner === focus.agent && item.set)
          sets.set(item.set, (sets.get(item.set) ?? 0) + 1)
      }
      card.stats = [...sets].map(([id, n]) => `${itemName("zzz", "sets", id)} ×${n}`)
    }
    return card
  }
  card.headline = `${card.headline} · ${itemName("zzz", "sets", disc.set)} [${disc.slot}] +${disc.level}`
  card.main = statName(disc.main)
  card.stats = discValues(disc).map(
    ({ key, value }) => `${statName(key, false)} ${value}${key.endsWith("_") ? "%" : ""}`,
  )
  const plan = discPlans.find(row => row.agent === focus.agent)
  const rating = plan && rateDisc(disc, policyFor(plan, defaultSettings))
  if (rating && agent)
    card.reference = t.overlayEstimate(rating.equivalentCrit.toFixed(2), rating.score.toFixed(2))
  card.note = disc.ownerUnknown
    ? t.ownerUnknown
    : disc.owner
      ? t.overlayWearer(agentName(disc.owner))
      : t.free
  return card
}
