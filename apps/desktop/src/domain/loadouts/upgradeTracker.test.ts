// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { mainStatValue } from "@/domain/builds"
import { type Artifact, SLOTS } from "@/domain/good"
import type { PanelRead, UpgradeRead } from "@/lib/backend/enhancement"
import { piece } from "./fixtures/artifacts"
import { followCharacter, panelIndex } from "./panel"
import { SUBSTATS } from "./profiles"
import { upgradeTracker } from "./upgradeTracker"

const start = 1_000_000
const labels = panelIndex([], [])
const keys: readonly string[] = SUBSTATS
const seed: Artifact = {
  ...piece(),
  guid: "test-item",
  level: 0,
  substats: [
    { key: "critRate_", value: 3.9 },
    { key: "critDMG_", value: 7.8 },
    { key: "def", value: 19 },
  ],
  unactivatedSubstats: [{ key: "atk", value: 16 }],
}
const revealed = {
  ...seed,
  level: 4,
  substats: [...seed.substats, ...seed.unactivatedSubstats],
  unactivatedSubstats: [],
}
const raised = {
  ...revealed,
  level: 8,
  substats: revealed.substats.with(1, { key: "critDMG_", value: 14.8 }),
}

function screen(item: Artifact, extra?: Partial<UpgradeRead>): PanelRead {
  return {
    view: "enhancement",
    slot: SLOTS.indexOf(item.slotKey),
    character: null,
    main: labels.mains.indexOf(item.mainStatKey),
    set: null,
    stats: [],
    size: [2560, 1440],
    grid: [],
    list: false,
    active: null,
    upgrade: {
      level: item.level,
      mainValue: mainStatValue(item.rarity, item.mainStatKey, item.level) ?? null,
      rolls: item.substats.map(({ key, value }) => [keys.indexOf(key), value]),
      ...extra,
    },
  }
}

const fade: PanelRead = {
  ...screen(seed),
  view: "unknown",
  upgrade: undefined,
  slot: null,
  main: null,
}

it("starts on the enhancement screen without a prior character or inventory match", () => {
  const track = upgradeTracker()
  const tick = (item: Artifact, offset: number) =>
    track(screen(item), labels, [], undefined, start + offset)
  expect(tick(seed, 0)?.checking).toBe(true)
  const first = tick(seed, 300)
  expect(first?.piece?.level).toBe(0)
  expect(first?.piece?.setKey).toBe("")
  expect(first?.checking).toBe(false)
  expect(tick(revealed, 600)?.piece?.level).toBe(0)
  const fourth = tick(revealed, 900)
  expect(fourth?.previous?.substats).toHaveLength(3)
  expect(fourth?.piece?.substats).toHaveLength(4)
  tick(raised, 1200)
  const eighth = tick(raised, 1500)
  expect(eighth?.previous?.level).toBe(4)
  expect(eighth?.piece?.level).toBe(8)
  expect(tick(raised, 1800)?.previous?.level).toBe(4)
  expect(tick(raised, 2100)?.checking).toBe(false)
})

it("rejects a projected main stat, duplicate keys, missing rows and stale first reads", () => {
  const track = upgradeTracker()
  const read = (panel: PanelRead, offset: number) =>
    track(panel, labels, [], undefined, start + offset)
  read(screen(raised), 0)
  expect(read(screen(raised), 3500)?.piece).toBeUndefined()
  expect(read(screen(raised), 3800)?.piece?.level).toBe(8)
  for (const extra of [
    { level: 12 },
    { mainValue: null },
    { rolls: screen(raised).upgrade?.rolls.slice(1) ?? [] },
    { rolls: screen(raised).upgrade?.rolls.map((): [number, number] => [0, 3.9]) ?? [] },
  ]) {
    const panel = screen(raised, extra)
    read(panel, 4100)
    const invalid = read(panel, 4300)
    expect(invalid?.checking).toBe(false)
    expect(invalid?.piece?.level).toBe(8)
  }
  const missed = read(fade, 6000)
  expect(missed?.piece?.level).toBe(8)
  expect(missed?.checking).toBe(true)
  expect(read(fade, 6900)).toBeUndefined()
})

it("keeps a verified identity across a fade and does not score a pending fourth line twice", () => {
  const track = upgradeTracker()
  const inventory = [seed, { ...seed, guid: "other-item", setKey: "B" }]
  const list: PanelRead = { ...fade, view: "artifact", list: true, slot: 0 }
  const direct = screen({ ...revealed, level: 0 })
  track(list, labels, inventory, 0, start)
  track(fade, labels, inventory, undefined, start + 100)
  const read = (panel: PanelRead, at: number) =>
    track(panel, labels, inventory, undefined, start + at)
  read(direct, 300)
  const matched = read(direct, 600)
  expect(matched?.piece?.setKey).toBe("A")
  expect(matched?.piece?.substats).toHaveLength(3)
  read(screen(revealed), 900)
  const confirmed = read(screen(revealed), 1200)
  expect(confirmed?.piece?.setKey).toBe("A")
  expect(confirmed?.previous?.substats).toHaveLength(3)
  expect(confirmed?.piece?.unactivatedSubstats).toHaveLength(0)
  expect(seed.substats).toHaveLength(3)
  expect(seed.level).toBe(0)
  read({ ...fade, view: "inventory" }, 1500)
  read(screen(seed), 1800)
  expect(read(screen(seed), 2100)?.piece?.setKey).toBe("")
})

it("holds a fourth line through partial reads and clears progress on a switch or loss of focus", () => {
  const track = upgradeTracker()
  const read = (panel: PanelRead | null, at: number) =>
    track(panel, labels, [], undefined, start + at)
  const four = screen({ ...revealed, level: 0 })
  read(four, 0)
  read(four, 200)
  read(screen(seed), 500)
  expect(read(screen(seed), 800)?.piece?.substats).toHaveLength(4)
  const other = screen({
    ...revealed,
    slotKey: "plume",
    mainStatKey: "atk",
    substats: revealed.substats.slice(0, 3),
  })
  expect(read(other, 1100)?.piece).toBeUndefined()
  read(four, 1500)
  read(four, 1800)
  expect(read(null, 1900)).toBeUndefined()
  expect(read(four, 2100)?.piece).toBeUndefined()
})

it("uses a live update for the same piece under the enhancement animation", () => {
  const track = upgradeTracker()
  track(screen(revealed), labels, [revealed], undefined, start, true)
  track(screen(revealed), labels, [revealed], undefined, start + 300, true)
  const update = track(fade, labels, [raised], undefined, start + 600, true)
  expect(update?.piece?.level).toBe(8)
  expect(update?.previous?.level).toBe(4)
  for (const at of [900, 1200]) {
    const lag = track(screen(revealed), labels, [raised], undefined, start + at, true)
    expect(lag?.piece?.level).toBe(8)
  }
  const first = followCharacter(undefined, "character", { character: "Test" }, start)
  expect(followCharacter(first.context, "enhancement", {}, start + 600).focus.carried).toBe(true)
  expect(followCharacter(undefined, "enhancement", {}, start + 600).focus.character).toBeUndefined()
})

it("updates from the live inventory without another OCR call and ignores stale frames and other items", () => {
  const track = upgradeTracker()
  const list = { ...fade, view: "artifact" as const, list: true, slot: 0 }
  track(list, labels, [seed], 0, start, true)
  expect(track.sync([{ ...revealed, guid: "elsewhere" }], start + 50)).toBeUndefined()
  const first = track.sync([revealed], start + 70)
  expect(first?.synced).toBe(true)
  expect(first?.piece?.level).toBe(4)
  expect(first?.previous?.level).toBe(0)
  const second = track.sync([raised], start + 110)
  expect(second?.piece?.level).toBe(8)
  expect(second?.initial?.level).toBe(0)
  expect(second?.previous?.level).toBe(4)
  expect(track.sync([revealed], start + 120)).toBeUndefined()
  expect(
    track(screen(revealed), labels, [raised], undefined, start + 250, true)?.piece?.level,
  ).toBe(8)
  track({ ...fade, view: "salvage" }, labels, [raised], undefined, start + 300, true)
  expect(track.sync([{ ...raised, level: 9 }], start + 310)).toBeUndefined()
})

it("does not carry a set across impossible rolls or a new selection", () => {
  const track = upgradeTracker()
  const read = (item: Artifact, at: number) =>
    track(screen(item), labels, [revealed], undefined, start + at)
  read(revealed, 0)
  expect(read(revealed, 200)?.piece?.setKey).toBe("A")
  const other = { ...raised, substats: raised.substats.with(0, { key: "critRate_", value: 7.8 }) }
  read(other, 500)
  const next = read(other, 800)
  expect(next?.piece?.setKey).toBe("")
  expect(next?.previous).toBeUndefined()
})

it("fills in a set and guid when a later sync uniquely identifies the same screen read", () => {
  const track = upgradeTracker()
  const read = (item: Artifact, inventory: Artifact[], at: number) =>
    track(screen(item), labels, inventory, undefined, start + at, true)
  const direct = { ...revealed, setKey: "", guid: undefined }
  expect(read(direct, [], 0)?.piece).toBeUndefined()
  expect(read(direct, [], 200)?.piece?.setKey).toBe("")
  const identified = read(direct, [{ ...revealed, guid: "synced-item" }], 400)
  expect(identified?.piece?.setKey).toBe("A")
  expect(identified?.piece?.guid).toBe("synced-item")
  expect(identified?.previous).toBeUndefined()
})

it("uses a title outside the inventory and rejects a conflicting set with identical rolls", () => {
  const track = upgradeTracker()
  const index = panelIndex([seed], [])
  const set = index.sets.indexOf("BlizzardStrayer")
  expect(index.words.pieces?.[0]?.[set]).toBeTruthy()
  const read = (set: number | null, offset: number) =>
    track({ ...screen(seed), set }, index, [seed], undefined, start + offset)
  read(set, 0)
  const identified = read(null, 200)
  expect(identified?.piece?.setKey).toBe("BlizzardStrayer")
  expect(identified?.piece?.guid).toBeUndefined()
  expect(read(null, 400)?.piece?.setKey).toBe("BlizzardStrayer")
  expect(read(0, 600)?.piece).toBeUndefined()
  expect(read(0, 800)?.piece?.guid).toBe(seed.guid)
})

it("matches a legal upgrade against a lagging snapshot without guessing across sets", () => {
  function read(inventory: Artifact[]) {
    const track = upgradeTracker()
    track(screen(raised), labels, inventory, undefined, start)
    return track(screen(raised), labels, inventory, undefined, start + 300)
  }
  const matched = read([seed])
  expect(matched?.piece?.setKey).toBe(seed.setKey)
  expect(matched?.piece?.level).toBe(8)
  expect(matched?.previous?.level).toBe(0)
  const duplicate = { ...seed, guid: "other" }
  const sameSet = read([seed, duplicate])
  expect(sameSet?.piece?.setKey).toBe(seed.setKey)
  expect(sameSet?.piece?.guid).toBeUndefined()
  expect(read([seed, { ...duplicate, setKey: "B" }])?.piece?.setKey).toBe("")
  const pending = [{ key: "eleMas", value: 23 }]
  expect(read([{ ...seed, unactivatedSubstats: pending }])?.piece?.setKey).toBe("")
})

it("keeps the initial piece and the last increase across long animations and inventory sync", () => {
  const track = upgradeTracker()
  const inventory = [seed, { ...seed, guid: "other", setKey: "B" }]
  const list = { ...fade, view: "artifact" as const, list: true, slot: 0 }
  track(list, labels, inventory, 0, start)
  const read = (item: Artifact, offset: number) =>
    track(screen(item), labels, inventory, undefined, start + offset)
  read(seed, 200)
  expect(read(seed, 500)?.piece?.guid).toBe(seed.guid)
  track(fade, labels, inventory, undefined, start + 5400)
  read(revealed, 6000)
  const fourth = read(revealed, 6400)
  expect(fourth?.piece?.setKey).toBe(seed.setKey)
  expect(fourth?.previous?.level).toBe(0)
  track(null, labels, inventory, undefined, start + 7000)
  read(raised, 13000)
  const eighth = read(raised, 13300)
  expect(eighth?.initial?.level).toBe(0)
  expect(eighth?.previous?.level).toBe(4)
  const synced = track(screen(raised), labels, [raised], undefined, start + 13800, true)
  expect(synced?.initial?.level).toBe(0)
  expect(synced?.previous?.level).toBe(4)
  expect(synced?.piece?.level).toBe(8)
})

it("keeps an inactive fourth line out of the score before +4, including a partial level-up", () => {
  const index = panelIndex([seed], [])
  const track = upgradeTracker()
  const read = (item: Artifact, offset: number, extra?: Partial<UpgradeRead>) =>
    track({ ...screen(item, extra), set: 0 }, index, [seed], undefined, start + offset)
  expect(read(seed, 0, { mainValue: null })?.titleSet).toBe(seed.setKey)
  read(seed, 200)
  read(seed, 400)
  const partial = { ...revealed, level: 2 }
  read(partial, 600)
  const result = read(partial, 800)
  expect(result?.piece?.level).toBe(2)
  expect(result?.piece?.substats).toHaveLength(3)
  expect(result?.piece?.unactivatedSubstats).toHaveLength(1)
  const obscured = read(partial, 5000, { rolls: [] })
  expect(obscured?.checking).toBe(true)
  expect(obscured?.piece?.level).toBe(2)
  read(revealed, 5300)
  const active = read(revealed, 5600)
  expect(active?.piece?.substats).toHaveLength(4)
  expect(active?.previous?.level).toBe(2)
})
