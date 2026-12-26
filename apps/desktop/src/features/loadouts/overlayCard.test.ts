// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { type Upgrade, upgrades } from "@/domain/loadouts/enhancement"
import { flower, piece, profile } from "@/domain/loadouts/fixtures/artifacts"
import { panelDisplay } from "@/domain/loadouts/panel"
import { forecast, pieceScore } from "@/domain/loadouts/score"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import type { PanelRead } from "@/lib/backend/enhancement"
import { obtainedNote, overlayCard, overlayFrame } from "./overlayCard"

vi.mock("@/lib/route", () => ({ navigate: vi.fn() }))

const first: Upgrade = {
  character: "Aino",
  index: 0,
  slot: "flower",
  current: 21,
  base: 25,
  expected: 45,
  gain: 20,
  chance: 1,
  baseline: "available",
}
const target = "Anastasya"
const second = { ...first, index: 1, character: target, expected: 35, gain: 10 }
const data = {
  borrow: false,
  settings: {
    overrides: { [target]: { ...profile, weights: { critRate_: 100, critDMG_: 100 } } },
    team: [],
  },
  artifacts: [
    { ...flower, level: 4, location: "Aino" },
    { ...flower, level: 8 },
  ],
  focus: {},
  rows: [first, second],
  pinned: "",
  live: false,
  failed: false,
}
const t = text.loadouts

it("publishes no idle card and shows inventory notices independently of analysis", () => {
  const popup = { kind: "potential" as const, title: "Test", summary: "", detail: "", expires: 60 }
  expect(overlayFrame(null, undefined, true)).toBeNull()
  const idle = overlayFrame(null, popup, true)
  expect(idle?.popupOnly).toBe(true)
  expect(idle?.popup).toBe(popup)
  expect(idle?.equipped).toBeUndefined()
  const active = overlayFrame(overlayCard({ ...data, live: true, pinned: target }), popup, true)
  expect(active?.popupOnly).toBeUndefined()
  expect(active?.equipped).toHaveLength(5)
  expect(active?.popup).toBe(popup)
})

it("briefly names an obtained piece only after it appears in the inventory", () => {
  const now = Date.UTC(2026, 4, 1, 10 - 8)
  const piece = { ...flower, guid: "synthetic" }
  const change = { guid: piece.guid, at: now, kind: "obtained" as const }
  expect(obtainedNote([], change, now)).toBeUndefined()
  expect(obtainedNote([piece], change, now)).toContain(t.obtained)
  expect(obtainedNote([piece], change, now + 5000)).toBeUndefined()
  expect(obtainedNote([piece], { ...change, kind: "enhanced" }, now)).toBeUndefined()
})

it("requires a unique item for salvage and distinguishes a stale inventory from a live verdict", () => {
  const report = {
    count: 1,
    roster: 3,
    reviewed: 0,
    rows: [{ state: "discard" as const, users: 2 }],
    bySet: new Map([[flower.setKey, { total: 8, discard: 1, onSet: 3, loose: 2 }]]),
    bySlot: new Map([[flower.slotKey, { total: 25, discard: 1, onSet: 4, loose: 10 }]]),
  }
  const pick = { ...data, artifacts: [{ ...flower, level: 0 }], salvage: { report, index: 0 } }
  const waiting = overlayCard({ ...pick, salvage: { report } })
  expect(waiting.title).toContain(t.scrapCount(1, 3))
  expect(waiting.note).toBe(t.scrapMatch)
  expect(waiting.salvage?.slot).toBeUndefined()
  const partial = overlayCard({
    ...pick,
    live: true,
    salvage: { report, setKey: flower.setKey, slot: flower.slotKey },
  })
  expect(partial.salvage?.set?.total).toBe(8)
  expect(partial.salvage?.slot?.loose).toBe(10)
  expect(partial.headline).toBe(t.scrapWait)
  expect(overlayCard(pick).salvage).toEqual(partial.salvage)
  const refreshing = overlayCard({
    ...pick,
    live: true,
    salvage: { summary: report, index: 0, setKey: flower.setKey, slot: flower.slotKey },
  })
  expect(refreshing.salvage).toEqual(partial.salvage)
  expect(refreshing.headline).toBe(t.scrapUpdating)
  expect(refreshing.stats).toHaveLength(0)
  expect(waiting.tracking).toBeUndefined()
  expect(overlayCard(pick).headline).toBe(t.scrapStale)
  expect(overlayCard({ ...pick, live: true }).headline).toBe(t.scrapDiscard)
  expect(
    overlayCard({ ...pick, live: true, salvage: { ...pick.salvage, slot: "plume" } }).headline,
  ).toBe(t.scrapWait)
  expect(
    overlayCard({ ...pick, live: true, salvage: { ...pick.salvage, incomplete: true } }).headline,
  ).toBe(t.scrapUnknown)
})

it("shows on-screen changes before a character is identified without offering a comparison", () => {
  const previous = { ...flower, level: 0, substats: flower.substats.slice(0, 3) }
  const item = { ...flower, setKey: "", level: 4 }
  const progress = { previous, piece: item, checking: false }
  const card = overlayCard({ ...data, progress })
  expect(card.scope).toBe(t.trackingUnbound)
  expect(card.headline).toContain("+4")
  expect(card.tracking?.[3]).toBe(t.trackingNew)
  expect(card.note).toContain("+0 → +4")
  expect(card.current).toBe("")
  expect(card.equipped).toBeUndefined()
  expect(card.matched).toBe(false)
  const pinned = overlayCard({ ...data, pinned: target, progress })
  expect(pinned.reference).toBe(t.trackingUnknownSet)
  expect(pinned.chance).toBe("—")
  expect(pinned.current).not.toBe("")
})

it("shows the last enhancement and score change at max level even without a candidate", () => {
  const previous = {
    ...flower,
    level: 16,
    substats: flower.substats.with(0, { key: "critRate_", value: 7 }),
  }
  const progress = { previous, piece: flower, checking: false }
  const card = overlayCard({ ...data, progress, pinned: target, rows: [] })
  expect(card.tracking?.[0]).toBe("+7.0%")
  expect(card.tracking?.filter(Boolean)).toHaveLength(1)
  expect(card.gain.startsWith("+")).toBe(true)
  expect(card.current).toBe(card.expected)
  expect(card.note).toContain(t.overlayMax)
  expect(card.headline).toContain("+20")
  expect(card.reference).toBe(t.noCurrent)
})

it("updates win chance after a roll, before and after the inventory catches up", () => {
  const weights = data.settings.overrides[target].weights
  const previous = { ...flower, guid: "test", level: 12, rolls: undefined }
  const item = {
    ...previous,
    level: 16,
    substats: previous.substats.with(0, { key: "critRate_", value: 14.4 }),
  }
  const worn = { ...piece("flower", "A", 46.62), location: target }
  const base = pieceScore(worn, weights)
  const expected = forecast(item, weights, base)
  if (!expected) throw new Error("missing projection")
  expect(expected.chance).toBeGreaterThan(0)
  expect(expected.chance).toBeLessThan(1)
  for (const snapshot of [previous, item]) {
    const card = overlayCard({
      ...data,
      pinned: target,
      artifacts: [worn, snapshot],
      rows: undefined,
      progress: { piece: item, previous, initial: previous, checking: false },
    })
    expect(card.chance).toBe(`${(100 * expected.chance).toFixed(1)}%`)
    expect(card.reference).toBe(`${t.overlayWorn} ${base.toFixed(1)}`)
  }
})

it("compares a worn piece against its starting score and never counts itself as a +20 rival", () => {
  const initial = { ...flower, level: 12, guid: "test", location: target, rolls: undefined }
  const previous = {
    ...initial,
    level: 16,
    substats: initial.substats.with(0, { key: "critRate_", value: 14.4 }),
  }
  const item = { ...previous, level: 20 }
  const options = {
    ...data,
    live: true,
    pinned: target,
    artifacts: [{ ...item }],
    progress: { piece: item, initial, previous, checking: false },
  }
  const card = overlayCard(options)
  expect(card.reference).toContain(t.trackingInitial)
  expect(card.chance).toBe("100.0%")
  const better = piece("flower", "A", 77.7)
  expect(overlayCard({ ...options, artifacts: [item, better] }).chance).toBe("0.0%")
  const spare = { ...item, location: "" }
  const worn = { ...piece(), location: target }
  const finished = overlayCard({
    ...options,
    artifacts: [worn, spare],
    progress: { piece: spare, initial: { ...initial, location: "" }, checking: false },
  })
  expect(finished.reference).toContain(t.overlayWorn)
  expect(finished.chance).toBe("100.0%")
})

it("keeps the five equipped rows and suggestion steady across incomplete page reads", () => {
  const page: PanelRead = {
    view: "character",
    list: false,
    size: [1920, 1080],
    grid: [],
    character: 0,
    slot: null,
    main: null,
    set: null,
    stats: [],
    active: null,
  }
  const display = panelDisplay()
  const first = display(page, { character: target }, "", 100)
  const stable = overlayCard({ ...data, focus: first })
  for (const view of ["unknown", "character", "unknown"] as const) {
    const focus = display({ ...page, view, character: null }, {}, "", 900)
    const card = overlayCard({ ...data, focus })
    expect(card.equipped).toHaveLength(5)
    expect(card.scope).toBe(stable.scope)
    expect(card.headline).toBe(stable.headline)
    expect(card.gain).toBe(stable.gain)
    expect(card.selection).toBeUndefined()
    expect(card.matched).toBe(false)
  }
  const expired = display({ ...page, character: null }, {}, "", 3200)
  expect(overlayCard({ ...data, focus: expired }).headline).toBe(t.overlayNeedCharacter)
})

it("waits for a character even when the selected artifact has a known owner", () => {
  const card = overlayCard({ ...data, focus: { index: 0, slot: "flower" } })
  expect(card.headline).toBe(t.overlayNeedCharacter)
  expect(card.note).toContain(t.overlayIdentified)
  expect(card.matched).toBe(false)
  expect(card.equipped).toBeUndefined()
  expect(card.stats).toHaveLength(0)
  expect(overlayCard({ ...data, failed: true }).headline).toBe(t.overlayFallback)
})

it("keeps equipped times visible with no suggestion and removes them on losing the character", () => {
  const farming = { slots: ["1d", "2d", "3d", "4d", "5d"], total: "6d" }
  const options = { ...data, farming, rows: [] }
  expect(overlayCard(options).farming).toBeUndefined()
  expect(overlayCard({ ...options, pinned: target }).farming?.total).toBe("6d")
  const focus = { character: target, carried: true, index: 1 }
  expect(overlayCard({ ...options, focus }).farming?.slots).toHaveLength(5)
  expect(overlayCard({ ...options, focus, rows: undefined }).farming?.total).toBe("6d")
})

it("never suggests another character's stronger candidate or a stale calculation", () => {
  const focus = { character: target, carried: true, index: 1 }
  expect(overlayCard({ ...data, focus }).matched).toBe(false)
  const card = overlayCard({ ...data, focus, verified: true })
  expect(card.matched).toBe(true)
  expect(card.scope).toContain(t.overlayCarried)
  expect(card.scope).toContain(lookup("characters", target).name)
  expect(card.expected).toBe(second.expected.toFixed(1))
  expect(card.note).toContain(t.overlayNext(12))
  const empty = overlayCard({ ...data, focus, rows: [first] })
  expect(empty.main).toBe(t.overlayNoMatch)
  expect(empty.stats).toHaveLength(0)
  expect(overlayCard({ ...data, focus, rows: undefined }).headline).toBe(t.overlayPending)
})

it("honors a manual pin without losing the selected slot", () => {
  const focus = { character: first.character, index: 0 }
  const card = overlayCard({ ...data, focus, pinned: target })
  expect(card.scope).toContain(t.overlayManual)
  expect(card.scope).toContain(lookup("characters", target).name)
  expect(card.matched).toBe(false)
  expect(card.note).toBe(t.overlayUnverified)
  const other = overlayCard({ ...data, focus: { ...focus, slot: "plume" }, pinned: target })
  expect(other.stats).toHaveLength(0)
})

it("separates current and projected scores and shows a revealed fourth line", () => {
  const item = {
    ...flower,
    level: 0,
    substats: flower.substats.slice(0, 3),
    unactivatedSubstats: flower.substats.slice(3),
  }
  const card = overlayCard({ ...data, artifacts: [item], rows: [first], pinned: first.character })
  expect(card.current).toBe(first.current.toFixed(1))
  expect(card.expected).toBe(first.expected.toFixed(1))
  expect(card.stats).toHaveLength(4)
  expect(card.stats[3]).toContain(t.overlayPendingStat)
})

it("scores the verified max-level selection separately from the suggested piece", () => {
  const options = {
    ...data,
    focus: { index: 0, character: target },
    artifacts: [flower, { ...flower, level: 8 }],
    selection: "verified" as const,
  }
  const card = overlayCard(options)
  const score = (((27 + 20) * 100 * 6.6) / 850).toFixed(1)
  expect(card.selection?.current).toBe(score)
  expect(card.selection?.status).toBe(t.overlayMax)
  expect(card.selection?.gain).toBe("0")
  expect(card.current).toBe(second.current.toFixed(1))
  expect(card.matched).toBe(false)
  expect(overlayCard({ ...options, rows: [] }).selection?.current).toBe(score)
  expect(overlayCard({ ...options, selection: undefined }).selection).toBeUndefined()
})

it("shows a reserve and its count even when no remaining roll can beat the reference", () => {
  const card = overlayCard({
    ...data,
    pinned: target,
    verified: true,
    focus: { index: 1, slot: "flower" },
    rows: [first, { ...second, chance: 0, gain: 0, offSet: true, alternate: true }],
  })
  expect(card.title).toContain(t.overlayReserve)
  expect(card.main).toContain(t.overlayCount(1))
  expect(card.main).toContain(t.overlayOffSet)
  expect(card.main).toContain(t.overlayAlternate)
  expect(card.note).toBe(t.overlayNoGain)
  expect(card.matched).toBe(false)
  expect(card.gain).toBe("0")
  expect(card.equipped?.[0]?.gain).toBe("0")
  expect(card.equipped?.some(row => row.highest)).toBe(false)
  expect(card.stats.length).toBeGreaterThan(0)
})

it("labels a tentative selection and never presents it as confirmed", () => {
  const options = {
    ...data,
    focus: { possible: 0, character: target },
    artifacts: [flower, { ...flower, level: 8 }],
  }
  const score = (((27 + 20) * 100 * 6.6) / 850).toFixed(1)
  expect(overlayCard(options).selection).toBeUndefined()
  const card = overlayCard({ ...options, selection: "preview" })
  expect(card.selection?.current).toBe(score)
  expect(card.selection?.preview).toBe(true)
  expect(card.selection?.highest).toBe(false)
  expect(card.matched).toBe(false)
})

it("shows all five slots and the strongest gain independently of the active slot", () => {
  const owner = "TravelerAnemo"
  const equipped = { ...piece("sands", "BlizzardStrayer"), location: "Traveler" }
  const artifacts = [
    { ...flower, level: 0 },
    { ...piece("plume"), level: 12 },
    equipped,
    { ...flower, rarity: 4, location: "Traveler" },
    { ...piece("goblet"), location: target },
  ]
  const rows: Upgrade[] = [
    { ...first, gain: 99 },
    { ...first, character: owner, gain: 15 },
    { ...second, character: owner, slot: "plume", gain: 8 },
  ]
  const options = {
    ...data,
    artifacts,
    rows,
    pinned: owner,
    settings: { team: [], overrides: { [owner]: profile } },
    focus: { slot: "plume" as const, character: target },
  }
  const card = overlayCard(options)
  expect(card.equipped).toHaveLength(5)
  expect(card.equipped?.[0]?.rarity).toBe(4)
  expect(card.equipped?.[0]?.gain).toBe("+15.0")
  expect(card.equipped?.[0]?.highest).toBe(true)
  expect(card.equipped?.[1]?.active).toBe(true)
  expect(card.equipped?.[1]?.name).toBe(t.empty)
  expect(card.equipped?.[2]?.score).toBe(pieceScore(equipped, profile.weights).toFixed(1))
  expect(card.equipped?.[2]?.name).toBe(lookup("artifactSets", equipped.setKey).name)
  expect(card.equipped?.[3]?.score).toBe("—")
  expect(card.title).toContain(t.farmSlots.plume)
  expect(card.gain).toBe("+8.0")
  const pending = overlayCard({ ...options, rows: undefined })
  expect(pending.equipped?.[2]?.score).toBe(card.equipped?.[2]?.score)
  expect(pending.equipped?.some(row => row.highest)).toBe(false)
})

it("compares the verified selection with the best in its slot even while a hint is shown", () => {
  const focus = { index: 0, slot: "flower" as const, character: target }
  const other = { ...first, character: target, gain: 2.5, expected: 40, chance: 0.4 }
  const options = { ...data, focus, rows: [second, other], selection: "verified" as const }
  const card = overlayCard(options)
  card.note = t.tileProgress(1, 3)
  expect(card.gain).toBe("+10.0")
  expect(card.selection?.gain).toBe("+2.5")
  expect(card.selection?.chance).toBe("40.0%")
  expect(card.selection?.highest).toBe(false)
  expect(card.selection?.status).toBe(t.overlayLower("7.5"))
  const best = overlayCard({ ...options, focus: { ...focus, index: 1 }, verified: true })
  expect(best.selection?.highest).toBe(true)
  expect(best.selection?.status).toBe(t.overlayHighest)
  expect(best.selection?.gain).toBe(best.gain)
  expect(best.matched).toBe(true)
  const tie = overlayCard({ ...options, rows: [second, { ...other, gain: second.gain }] })
  expect(tie.selection?.status).toBe(t.overlayTied)
  expect(tie.matched).toBe(false)
  const preview = overlayCard({ ...options, focus: { ...focus, index: 1 }, selection: "preview" })
  expect(preview.selection?.highest).toBe(false)
  expect(preview.selection?.gain).toBe("—")
})

it("estimates an excluded piece against available gear without making it a suggestion", () => {
  const owned = { ...flower, location: "Other", level: 12 }
  const worn = { ...piece("flower"), location: target }
  const ready = piece("flower", "A", 31.08)
  const borrowed = { ...piece("flower", "A", 77.7), location: "Other" }
  const artifacts = [owned, worn, ready, borrowed]
  const input = {
    settings: data.settings,
    borrow: false,
    characters: [target],
    artifacts,
  }
  const options = {
    ...data,
    ...input,
    rows: upgrades(input),
    focus: { character: target, index: 0, slot: "flower" as const },
    selection: "verified" as const,
  }
  const card = overlayCard(options)
  expect(card.stats).toHaveLength(0)
  expect(card.equipped?.[0]?.highest).toBe(false)
  expect(card.selection?.status).toBe(t.overlayExcluded)
  expect(card.selection?.reference).toContain(t.overlayAvailable)
  expect(card.selection?.gain.startsWith("+")).toBe(true)
  expect(card.selection?.highest).toBe(false)
  const allowed = { ...input, artifacts: [{ ...owned, location: "" }, worn, ready] }
  const ranked = overlayCard({ ...options, ...allowed, rows: upgrades(allowed) })
  expect(card.selection?.gain).toBe(ranked.gain)
  expect(card.selection?.chance).toBe(ranked.chance)
  expect(ranked.selection?.highest).toBe(true)
})

it("never treats the projected score as a gain when there is no reference", () => {
  const options = {
    ...data,
    focus: { character: target, index: 1, slot: "flower" as const },
    selection: "verified" as const,
  }
  const card = overlayCard({ ...options, rows: [{ ...second, baseline: "none" }] })
  expect(card.gain).toBe("—")
  expect(card.selection?.status).toBe(t.noCurrent)
  expect(card.selection?.highest).toBe(false)
  expect(card.equipped?.[0]?.gain).toBe("—")
  expect(card.equipped?.[0]?.highest).toBe(false)
  expect(overlayCard({ ...options, rows: [] }).selection?.status).toBe(t.overlayExcluded)
  expect(overlayCard({ ...options, rows: undefined }).selection?.status).toBe(t.calculating)
})

it("shows a selected piece that breaks the set without suggesting it or reporting a gain", () => {
  const artifacts = [
    ...[
      piece("flower"),
      piece("plume"),
      piece("sands"),
      piece("goblet", "B"),
      piece("circlet"),
    ].map(item => ({ ...item, location: target })),
    { ...flower, level: 4, setKey: "C" },
  ]
  const rows = upgrades({ ...data, artifacts, characters: [target] })
  const card = overlayCard({
    ...data,
    artifacts,
    rows,
    selection: "verified",
    focus: { character: target, index: 5, slot: "flower" },
  })
  expect(card.selection?.status).toBe(t.overlayWrongSet)
  const tracked = overlayCard({
    ...data,
    artifacts,
    pinned: target,
    progress: { piece: artifacts[5], checking: false },
  })
  expect(tracked.reference).toBe(t.overlayWrongSet)
  expect(tracked.chance).toBe("—")
  expect(tracked.matched).toBe(false)
  expect(card.selection?.gain).toBe("—")
  expect(card.selection?.chance).toBe("—")
  expect(card.matched).toBe(false)
  expect(card.stats).toHaveLength(0)
  expect(card.equipped?.[0]?.gain).toBe("—")
})

it("does not round a rare win to zero or a near certainty to a guarantee", () => {
  function shown(chance: number) {
    return overlayCard({ ...data, rows: [{ ...second, chance }], pinned: target }).chance
  }
  expect(shown(0)).toBe("0.0%")
  expect(shown(1 / 16 ** 5)).toBe("<0.1%")
  expect(shown(1 - 1 / 16 ** 5)).toBe(">99.9%")
  expect(shown(1)).toBe("100.0%")
})

it("shows the companion and the same adjusted threshold in the list and on the enhancement screen", () => {
  const cup = piece("goblet", "BlizzardStrayer", 15.54)
  const inventory = [
    piece("flower"),
    piece("plume"),
    piece("sands"),
    piece("goblet", "B", 31.08),
    piece("circlet"),
  ]
  const seed = { ...flower, level: 12, rolls: undefined, setKey: "C" }
  const artifacts = [
    ...inventory.map(p => ({
      ...p,
      location: target,
      setKey: p.slotKey === "goblet" ? "B" : cup.setKey,
    })),
    cup,
    seed,
  ]
  const settings = { team: [], overrides: { [target]: { ...profile, sets: [cup.setKey] } } }
  const options = { ...data, settings, artifacts, pinned: target, characters: [target] }
  const rows = upgrades(options)
  const card = overlayCard({
    ...options,
    rows,
    selection: "verified",
    focus: { index: 6, slot: "flower" },
  })
  expect(card.main).toContain(lookup("artifactSets", cup.setKey).name)
  expect(card.reference).toContain(t.farmSlots.goblet)
  expect(card.selection?.reference).toBe(card.reference)
  const tracked = overlayCard({ ...options, rows, progress: { piece: seed, checking: false } })
  expect(tracked.reference).toContain(card.reference)
  expect(tracked.chance).toBe(card.chance)
  expect(tracked.chance).not.toBe("—")
})
