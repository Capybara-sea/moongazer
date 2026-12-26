// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { enhancementFrame, setEnhancementOverlay } from "./enhancement"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const command = vi.mocked(invoke)

const frame = {
  title: "Sample",
  live: false,
  matched: false,
  scope: "Test",
  headline: "Sample",
  main: "HP",
  stats: ["DEF"],
  current: "10",
  expected: "12",
  chance: "50%",
  gain: "+1",
  reference: "Test",
  note: "",
}

it("keeps one change label per stat on the enhancement screen only", async () => {
  command.mockResolvedValueOnce({ ...frame, tracking: ["New"], synced: true })
  expect((await enhancementFrame(true))?.synced).toBe(true)
  command.mockResolvedValueOnce({ ...frame, tracking: ["New"] })
  expect((await enhancementFrame())?.tracking).toHaveLength(1)
  for (const extra of [
    { tracking: [] },
    { tracking: [1] },
    { tracking: ["New"], game: "zzz" },
    { tracking: Array(5).fill(""), stats: Array(5).fill("DEF") },
  ]) {
    command.mockResolvedValueOnce({ ...frame, ...extra })
    await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("checks salvage scopes independently and rejects overlapping counts", async () => {
  const group = { name: "Sample", total: 8, discard: 3, onSet: 4, loose: 1 }
  command.mockResolvedValueOnce({ ...frame, salvage: { set: group, slot: null } })
  expect((await enhancementFrame(true))?.salvage).toEqual({ set: group, slot: undefined })
  for (const extra of [
    { salvage: { slot: { ...group, onSet: 5 } } },
    { salvage: { set: { ...group, discard: -1 } } },
    { salvage: { slot: { ...group, loose: 0.5 } } },
    { salvage: {}, game: "zzz" },
    { salvage: {}, tracking: ["New"] },
  ]) {
    command.mockResolvedValueOnce({ ...frame, ...extra })
    await expect(enhancementFrame(true)).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("expires inventory popups and only permits a test notice on a snapshot", async () => {
  const popup = {
    kind: "update",
    title: "Sample",
    detail: "",
    summary: "",
    expires: Date.now() + 6000,
  }
  command.mockResolvedValueOnce({ ...frame, popup })
  expect((await enhancementFrame())?.popup).toBeUndefined()
  command.mockResolvedValueOnce({ ...frame, popup: { ...popup, kind: "test" } })
  expect((await enhancementFrame())?.popup?.kind).toBe("test")
  command.mockResolvedValueOnce({ ...frame, live: true, popup })
  expect((await enhancementFrame())?.popup?.kind).toBe("update")
  command.mockResolvedValueOnce({ ...frame, live: true, popup, popupOnly: true })
  expect((await enhancementFrame())?.popupOnly).toBe(true)
  command.mockResolvedValueOnce({ ...frame, live: true, popupOnly: true })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  command.mockResolvedValueOnce({ ...frame, live: true, popup: { ...popup, expires: 1 } })
  expect((await enhancementFrame())?.popup).toBeUndefined()
  command.mockResolvedValueOnce({ ...frame, live: true, popup: { ...popup, kind: "anything" } })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
})

it("uses a display-only frame and clears it on close", async () => {
  command.mockResolvedValueOnce({ ...frame, other: "unused" })
  const card = await enhancementFrame()
  expect(command).toHaveBeenLastCalledWith("enhancement_frame", { waitForChange: false })
  expect(card?.stats).toHaveLength(1)
  expect(card?.farming).toBeUndefined()
  expect(Object.hasOwn(card ?? {}, "other")).toBe(false)
  await setEnhancementOverlay(null)
  expect(command).toHaveBeenLastCalledWith("set_enhancement_overlay", { card: null })
  command.mockResolvedValueOnce(null)
  expect(await enhancementFrame()).toBeNull()
})

it("keeps the target game on a development overlay frame", async () => {
  const discAdvice = ["upgrade", "tune"]
  command.mockResolvedValueOnce({
    ...frame,
    game: "zzz",
    matched: true,
    note: "Snapshot",
    rosterFarming: "Roster stage",
    discAdvice,
  })
  expect(await enhancementFrame(true)).toMatchObject({
    target: "zzz",
    rosterFarming: "Roster stage",
    discAdvice,
    matched: true,
    note: "Snapshot",
  })
  expect(command).toHaveBeenLastCalledWith("enhancement_frame", { waitForChange: true })
  command.mockResolvedValueOnce({ ...frame, game: "unknown" })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  for (const invalid of [
    { game: "zzz", discAdvice: ["one"] },
    { game: "zzz", discAdvice: [2, ""] },
    { game: "hsr", discAdvice },
    { game: "zzz", rosterFarming: 5 },
    { game: "hsr", rosterFarming: "Roster stage" },
  ]) {
    command.mockResolvedValueOnce({ ...frame, ...invalid })
    await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  }
})

const selection = {
  name: "Sample",
  status: "",
  highest: false,
  preview: false,
  current: "8.0",
  expected: "10",
  chance: "40%",
  gain: "+0.4",
  reference: "Test",
  other: "unused",
}

it("accepts only five equipped slots and validates the selection independently", async () => {
  const slot = {
    name: "Sample",
    icon: null,
    rarity: 5,
    level: "+20",
    score: "10.0",
    gain: "+1",
    highest: true,
    active: false,
    other: "unused",
  }
  const equipped = [slot, slot, slot, slot, slot]
  command.mockResolvedValueOnce({ ...frame, equipped, selection })
  const full = await enhancementFrame()
  expect(full?.equipped).toHaveLength(5)
  expect(full?.equipped?.[0]?.icon).toBeUndefined()
  expect(full?.equipped?.[4]?.score).toBe("10.0")
  expect(full?.selection?.gain).toBe("+0.4")
  expect(full?.gain).toBe("+1")
  expect(Object.hasOwn(full?.equipped?.[0] ?? {}, "other")).toBe(false)
  expect(Object.hasOwn(full?.selection ?? {}, "other")).toBe(false)
  for (const invalid of [
    { equipped: equipped.slice(1) },
    { equipped: [...equipped, slot] },
    { equipped: equipped.with(0, { ...slot, rarity: 6 }) },
    { equipped: [null, ...equipped.slice(1)] },
    { selection: { ...selection, gain: 0 } },
    { selection: { ...selection, highest: 1 } },
  ]) {
    command.mockResolvedValueOnce({ ...frame, ...invalid })
    await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("checks five farming estimates and a separate total", async () => {
  const farming = { slots: ["1d", "2d", "3d", "4d", "5d"], total: "6d" }
  command.mockResolvedValueOnce({ ...frame, farming: { ...farming, other: "unused" } })
  const times = (await enhancementFrame())?.farming
  expect(times?.slots).toHaveLength(5)
  expect(times?.total).toBe("6d")
  expect(Object.hasOwn(times ?? {}, "other")).toBe(false)
  for (const invalid of [
    { ...farming, slots: farming.slots.slice(1) },
    { ...farming, slots: [...farming.slots, "6d"] },
    { ...farming, slots: [1, 2, 3, 4, 5] },
    { ...farming, total: 6 },
  ]) {
    command.mockResolvedValueOnce({ ...frame, farming: invalid })
    await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("drops an expired marker and its selection and checks tile bounds", async () => {
  command.mockResolvedValueOnce({ ...frame, stats: [1] })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  const rect = [0.1, 0.1, 0.08, 0.14]
  const marker = { rects: [rect], expires: Date.now() + 10000 }
  command.mockResolvedValueOnce({ ...frame, marker })
  expect((await enhancementFrame())?.marker?.rects).toHaveLength(1)
  command.mockResolvedValueOnce({ ...frame, live: true, marker })
  expect((await enhancementFrame())?.marker?.rects[0]).toHaveLength(4)
  const multiple = { ...marker, rects: [rect, [0.2, 0.1, 0.08, 0.14]] }
  command.mockResolvedValueOnce({ ...frame, marker: multiple })
  expect((await enhancementFrame())?.marker?.rects).toHaveLength(2)
  command.mockResolvedValueOnce({ ...frame, matched: true, marker: multiple })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
  command.mockResolvedValueOnce({ ...frame, marker: { ...marker, expires: Date.now() - 1 } })
  expect((await enhancementFrame())?.marker).toBeUndefined()
  command.mockResolvedValueOnce({
    ...frame,
    matched: true,
    selection,
    note: "Sample",
    marker: { ...marker, expires: Date.now() - 1 },
  })
  const stale = await enhancementFrame()
  expect(stale?.matched).toBe(false)
  expect(stale?.selection).toBeUndefined()
  expect(stale?.note).toBe("")
  command.mockResolvedValueOnce({
    ...frame,
    live: true,
    marker: { ...marker, expires: Date.now() - 1 },
  })
  expect((await enhancementFrame())?.marker).toBeUndefined()
  command.mockResolvedValueOnce({
    ...frame,
    live: true,
    marker: { ...marker, rects: [rect, [0, 0, 1, 1]] },
  })
  await expect(enhancementFrame()).rejects.toMatchObject({ kind: "protocol" })
})
