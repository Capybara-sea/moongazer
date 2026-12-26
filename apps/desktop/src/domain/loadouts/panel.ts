// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatStat } from "@/domain/builds"
import { type Artifact, SLOTS } from "@/domain/good"
import { artifactTitles, lookup, statName } from "@/domain/names"
import { text } from "@/i18n"
import type { Combination, PanelRead, Vocabulary } from "@/lib/backend/enhancement"
import type { Focus } from "./enhancement"
import { MAINS, SUBSTATS } from "./profiles"

export type CharacterContext = { character: string; seenAt?: number }

// The last explicit name remains the scoring scope for this game session.
// Only an uninterrupted path from a recognized character can authorize a
// tile check. A carried name alone must not restore that permission.
export function followCharacter(
  previous: CharacterContext | undefined,
  view: PanelRead["view"] | undefined,
  focus: Focus,
  now: number,
): { focus: Focus; context?: CharacterContext } {
  if ((view === "character" || view === "artifact") && focus.character) {
    return { focus, context: { character: focus.character, seenAt: now } }
  }
  const details = view === "artifact" || view === "enhancement" ? focus : {}
  if (!previous) return { focus: details }
  const { character, seenAt } = previous
  const recent = seenAt !== undefined && now >= seenAt && now - seenAt <= 3000
  const keep = recent && (view === "artifact" || view === "enhancement")
  return {
    focus: { ...details, character, carried: true },
    context: { character, seenAt: keep ? now : recent && view === "unknown" ? seenAt : undefined },
  }
}

// A missed title or slot must not collapse the equipment table and restart
// the ranking worker. Keep only display labels, never a selected piece or
// evidence for carrying a name into the list. Misses do not renew the timer.
export function panelDisplay() {
  let last: { character: string; carried?: boolean; slot?: Focus["slot"]; at: number } | undefined
  return (panel: PanelRead | null, focus: Focus, pinned: string, now: number): Focus => {
    const previous = last
    last = undefined
    if (
      !panel ||
      panel.view === "inventory" ||
      (pinned && focus.character && pinned !== focus.character)
    )
      return focus
    const character = pinned || focus.character
    const characterPage = panel.view === "character" && !panel.list
    if (
      previous &&
      now >= previous.at &&
      now - previous.at <= 3000 &&
      (!character || character === previous.character)
    ) {
      if (!character && (characterPage || panel.view === "unknown")) {
        last = previous
        if (characterPage) last = { ...previous, carried: undefined, slot: undefined }
        return { character: last.character, carried: last.carried, slot: last.slot }
      }
      if (character && !characterPage && !focus.slot && previous.slot) {
        last = previous
        return { character, carried: previous.carried, slot: previous.slot }
      }
    }
    if (character) {
      last = { character, carried: focus.carried, slot: focus.slot, at: now }
    }
    return focus
  }
}

// Only possible labels and formatted numbers cross the local OCR boundary.
// Screen text that isn't in this vocabulary never leaves the scanner.
export function panelIndex(artifacts: Artifact[], characters: string[]) {
  const { sets, titles } = artifactTitles(
    artifacts.map(p => p.setKey),
    SLOTS,
  )
  const mains = [
    ...new Set([...artifacts.map(p => p.mainStatKey), "hp", "atk", ...Object.values(MAINS).flat()]),
  ]
  const words: Vocabulary = {
    characters: characters.map(key => lookup("characters", key).name),
    slots: SLOTS.map(slot => text.game.slots[slot]),
    sets: sets.map(key => lookup("artifactSets", key).name),
    pieces: titles,
    mains: mains.map(key => [
      statName(key),
      key.endsWith("_"),
      SLOTS.flatMap((slot, i) =>
        (
          slot === "flower"
            ? key === "hp"
            : slot === "plume"
              ? key === "atk"
              : MAINS[slot].includes(key)
        )
          ? [i]
          : [],
      ),
    ]),
    stats: [],
    rolls: SUBSTATS.map(key => [statName(key), key.endsWith("_")]),
  }
  const known = new Map<string, number>()
  function add(key: string, value: number) {
    const pair: [string, string] = [statName(key), formatStat(key, value)]
    const token = pair.join("|")
    const previous = known.get(token)
    if (previous !== undefined) return previous
    const index = words.stats.push(pair) - 1
    known.set(token, index)
    return index
  }
  const panels = artifacts.flatMap((piece, index) => {
    if (piece.substats.length < 3 || piece.substats.length > 4) return []
    const pending = piece.substats.length === 3 && piece.unactivatedSubstats[0]
    const combination: Combination = {
      pending: pending ? add(pending.key, pending.value) : undefined,
      main: mains.indexOf(piece.mainStatKey),
      set: sets.indexOf(piece.setKey),
      stats: piece.substats.map(s => add(s.key, s.value)),
    }
    return [{ index, slot: piece.slotKey, combination }]
  })

  function match(read: PanelRead): Focus {
    const character = read.character === null ? undefined : characters[read.character]
    const slot = read.slot === null ? undefined : SLOTS[read.slot]
    const observed = read.stats
    const missingLabel = read.main === null || read.set === null
    if (
      !slot ||
      (read.main === null && read.set === null) ||
      observed.length < (missingLabel ? 3 : 2) ||
      observed.length > 4 ||
      new Set(observed).size !== observed.length
    )
      return { character, slot }
    // Check supersets before accepting three rows. A missed fourth row
    // could otherwise turn a partial read into a different piece.
    const found = panels.filter(
      p =>
        p.slot === slot &&
        (read.set === null || p.combination.set === read.set) &&
        (read.main === null || p.combination.main === read.main) &&
        observed.every(i => p.combination.stats.includes(i) || p.combination.pending === i),
    )
    // Some views also print the known inactive fourth substat. All
    // three active rows must still be present when it is visible.
    const [only] = found
    if (!only || found.length !== 1) return { character, slot, ambiguous: found.length > 1 }
    const missed =
      only.combination.stats.filter(i => !observed.includes(i)).length + Number(missingLabel)
    if (missed === 0) return { character, slot, index: only.index }
    // A single missing field may allow a score preview. It never supplies
    // the verified index used for outlines or a page check.
    if (missed === 1) return { character, slot, possible: only.index }
    return { character, slot }
  }
  function candidates(slot: Artifact["slotKey"]) {
    return panels.filter(p => p.slot === slot).map(p => p.combination)
  }
  return { words, mains, sets, match, candidates }
}
