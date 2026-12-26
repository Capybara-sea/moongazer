// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { formatStat, mainStatValue } from "@/domain/builds"
import { builds } from "@/domain/gameBuilds"
import { type Artifact, SLOTS, type Substat } from "@/domain/good"
import type { PanelRead } from "@/lib/backend/enhancement"
import { SUBSTATS } from "./profiles"

export type EnhancementProgress = {
  piece?: Artifact
  titleSet?: string
  previous?: Artifact
  initial?: Artifact
  checking: boolean
  synced?: boolean
}

const tiers: Record<string, Record<string, number[]>> = builds.substatRolls

function screenPiece(panel: PanelRead, mains: string[], setKey: string): Artifact | undefined {
  const { upgrade } = panel
  const slotKey = panel.slot === null ? undefined : SLOTS[panel.slot]
  const mainStatKey = panel.main === null ? undefined : mains[panel.main]
  if (!slotKey || !mainStatKey || !upgrade || upgrade.level === null || upgrade.mainValue === null)
    return
  const { level, mainValue } = upgrade
  // The main stat is the actual value at the displayed level. A green material
  // preview or a half-read number must not advance the tracked item.
  const rarity = [5, 4, 3, 2, 1].find(rank => {
    const value = mainStatValue(rank, mainStatKey, level)
    return (
      value !== undefined &&
      Math.abs(value - mainValue) <= (mainStatKey.endsWith("_") ? 0.051 : 0.51)
    )
  })
  if (!rarity) return
  const substats: Substat[] = []
  for (const [i, value] of upgrade.rolls) {
    const key = SUBSTATS[i]
    if (!key || key === mainStatKey || substats.some(s => s.key === key)) return
    const values = tiers[rarity]?.[key]
    const slack = key.endsWith("_") ? 0.06 : 0.6
    if (
      !values ||
      value < Math.min(...values) - slack ||
      value > (1 + Math.floor(level / 4)) * Math.max(...values) + slack
    )
      return
    substats.push({ key, value })
  }
  const steps = Math.floor(level / 4)
  if (
    !substats.length ||
    substats.length < Math.min(4, rarity - 2 + steps) ||
    substats.length > Math.min(4, rarity - 1 + steps)
  )
    return
  return {
    slotKey,
    mainStatKey,
    level,
    rarity,
    substats,
    setKey,
    location: "",
    lock: false,
    unactivatedSubstats: [],
    astralMark: false,
    elixirCrafted: false,
  }
}

function containsStats(a: Artifact, b: Artifact) {
  return (
    (!a.setKey || !b.setKey || a.setKey === b.setKey) &&
    a.slotKey === b.slotKey &&
    a.mainStatKey === b.mainStatKey &&
    a.rarity === b.rarity &&
    a.level === b.level &&
    b.substats.every(({ key, value }) =>
      a.substats.some(s => s.key === key && formatStat(key, s.value) === formatStat(key, value)),
    )
  )
}

function sameStats(a: Artifact, b: Artifact) {
  return a.substats.length === b.substats.length && containsStats(a, b)
}

function matchesScreen(item: Artifact, read: Artifact) {
  if (sameStats(item, read)) return true
  const pending = item.substats.length === 3 && item.unactivatedSubstats[0]
  return !!pending && sameStats({ ...item, substats: [...item.substats, pending] }, read)
}

function follows(before: Artifact, after: Artifact) {
  if (
    before.slotKey !== after.slotKey ||
    before.mainStatKey !== after.mainStatKey ||
    before.rarity !== after.rarity ||
    before.level >= after.level ||
    (before.guid && after.guid && before.guid !== after.guid) ||
    (before.setKey && after.setKey && before.setKey !== after.setKey)
  )
    return false
  const rolls = Math.floor(after.level / 4) - Math.floor(before.level / 4)
  if (!rolls) return matchesScreen({ ...before, level: after.level }, after)
  const pending = before.substats.length === 3 && before.unactivatedSubstats[0]
  if (pending && rolls > 0 && !after.substats.some(s => s.key === pending.key)) return false
  if (
    !before.substats.every(s => after.substats.some(t => s.key === t.key)) ||
    after.substats.length !== Math.min(4, before.substats.length + rolls)
  )
    return false
  let minimum = 0
  let maximum = 0
  for (const { key, value } of after.substats) {
    const activated = pending && key === pending.key && pending.value > 0
    const old = activated ? pending.value : (before.substats.find(s => s.key === key)?.value ?? 0)
    if (activated) {
      minimum++
      maximum++
    }
    const gain = value - old
    const slack = key.endsWith("_") ? 0.101 : 1
    if (formatStat(key, value) === formatStat(key, old)) continue
    const options = tiers[after.rarity]?.[key]
    if (!options || gain < Math.min(...options) - slack) return false
    const min = Math.ceil((gain - slack) / Math.max(...options))
    const max = Math.floor((gain + slack) / Math.min(...options))
    if (min > max || (max === 1 && !options.some(n => Math.abs(n - gain) <= slack))) return false
    minimum += min
    maximum += max
  }
  return minimum <= rolls && rolls <= maximum
}

// Screen values can lead the snapshot. Only attach an inventory identity
// when the selection or the visible roll history singles out one piece.
function identify(read: Artifact, inventory: Artifact[], prior?: Artifact) {
  const linked = prior && (matchesScreen(prior, read) || follows(prior, read)) ? prior : undefined
  if (linked?.setKey && !read.setKey) read = { ...read, setKey: linked.setKey }
  const exact = inventory.filter(p => matchesScreen(p, read))
  const synced = linked?.guid && exact.find(p => p.guid === linked.guid)
  if (synced) return { piece: synced }
  if (!linked?.guid && exact.length === 1 && exact[0]) return { piece: exact[0] }
  if (linked?.guid && matchesScreen(linked, read)) return { piece: linked }
  const candidates = linked?.guid
    ? [linked]
    : exact.length
      ? exact
      : inventory.filter(p => follows(p, read))
  const [first] = candidates
  if (!first) return { piece: read }
  if (candidates.length > 1) {
    const setKey = candidates.every(p => p.setKey === first.setKey) ? first.setKey : read.setKey
    return { piece: { ...read, setKey } }
  }
  // Below the next roll, the previewed fourth line is still inactive.
  if (Math.floor(first.level / 4) === Math.floor(read.level / 4))
    return { before: first, piece: { ...first, level: read.level } }
  return {
    before: first,
    piece: {
      ...read,
      setKey: first.setKey,
      guid: first.guid,
      location: first.location,
      unactivatedSubstats: read.substats.length === 3 ? first.unactivatedSubstats : [],
    },
  }
}

export function upgradeTracker() {
  let confirmed: Artifact | undefined
  let previous: Artifact | undefined
  let initial: Artifact | undefined
  let pending: Artifact | undefined
  let pendingAt = 0
  let selected: Artifact | undefined
  let at: number | undefined
  function sync(inventory: Artifact[], now: number): EnhancementProgress | undefined {
    const last = confirmed ?? selected
    if (!last?.guid || at === undefined) return
    const item = inventory.find(p => p.guid === last.guid)
    if (!item || !follows(last, item)) return
    previous = last
    initial ??= last
    confirmed = item
    pending = selected = undefined
    at = now
    return { piece: item, initial, previous, checking: false, synced: true }
  }
  function track(
    panel: PanelRead | null,
    { mains, sets }: { mains: string[]; sets: string[] },
    inventory: Artifact[],
    selection: number | undefined,
    now: number,
    live = false,
  ): EnhancementProgress | undefined {
    // Hide stale details on focus loss or a long animation, but retain the
    // comparison until another item or a different page is confirmed.
    if (!panel) {
      pending = undefined
      at = undefined
      return
    }
    if (now < pendingAt || now - pendingAt > 3000) pending = undefined
    const last = confirmed ?? selected
    const setKey = panel.set === null ? "" : (sets[panel.set] ?? "")
    const fade =
      !panel.list &&
      (panel.view === "unknown" ||
        (panel.view === "artifact" &&
          panel.set === null &&
          !panel.stats.length &&
          (panel.slot === null || last?.slotKey === SLOTS[panel.slot])))
    if (panel.view !== "enhancement" && !fade) {
      confirmed = previous = initial = pending = undefined
      selected = selection === undefined ? undefined : inventory[selection]
      at = selected ? now : undefined
      return
    }
    if (
      last &&
      ((panel.slot !== null && last.slotKey !== SLOTS[panel.slot]) ||
        (setKey && last.setKey && last.setKey !== setKey))
    ) {
      confirmed = previous = initial = pending = selected = undefined
      at = undefined
    }
    // Auto sync can see a completed upgrade while the animation hides the rows.
    if (live) sync(inventory, now)
    const guid = live && confirmed?.guid
    const synced = guid && inventory.find(p => p.guid === guid)
    const fromInventory = !!synced && !!confirmed && sameStats(synced, confirmed)
    const read = fade ? undefined : screenPiece(panel, mains, setKey)
    // A single missed frame or the first frame of an upgrade should not
    // replace the last result with a flashing status message.
    const recent = at !== undefined && now >= at && now - at <= 3000
    const checking = !confirmed || at === undefined || (!fromInventory && now - at >= 1200)
    const sameTitle = !!setKey && confirmed?.setKey === setKey && !fade && at !== undefined
    const held = {
      titleSet: setKey,
      piece: recent || sameTitle ? confirmed : undefined,
      initial,
      previous,
      checking,
      synced: fromInventory,
    }
    if (
      !read ||
      (confirmed &&
        confirmed.substats.length > read.substats.length &&
        containsStats(confirmed, read))
    ) {
      pending = undefined
      if (fade && (!confirmed || !recent)) return
      return held
    }
    if (synced && fromInventory && follows(read, synced)) {
      return { piece: synced, initial, previous, checking: false, synced: true }
    }
    const repeated = pending && sameStats(pending, read)
    if (!repeated && !(recent && confirmed && matchesScreen(confirmed, read))) {
      pending = read
      pendingAt = now
      return held
    }
    if (repeated && !read.setKey && pending?.setKey) read.setKey = pending.setKey
    pending = read
    pendingAt = now
    const prior = confirmed ?? selected
    const { piece, before } = identify(read, inventory, prior)
    if (prior && follows(prior, piece)) {
      previous = prior
      initial ??= prior
    } else if (
      !prior ||
      !sameStats(prior, piece) ||
      (prior.guid && piece.guid && prior.guid !== piece.guid)
    ) {
      previous = before
      initial = before ?? piece
    } else {
      initial ??= piece
    }
    confirmed = piece
    selected = undefined
    at = now
    return {
      piece,
      initial,
      previous,
      checking: false,
      synced: live && !!piece.guid && inventory.includes(piece),
    }
  }
  return Object.assign(track, { sync })
}
