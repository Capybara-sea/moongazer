// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { invoke } from "@tauri-apps/api/core"
import { beforeEach, expect, it, vi } from "vitest"
import { inspectArtifact, type ScreenTarget } from "./artifactScreen"
import {
  checkArtifactTiles,
  readEnhancementPanel,
  requestArtifactPng,
  saveArtifactPng,
  type Vocabulary,
} from "./enhancement"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const command = vi.mocked(invoke)
const target: ScreenTarget = {
  character: "Test",
  slot: "Flower",
  set: "Sample",
  main: ["HP", "4780"],
  substats: [
    ["ATK", "20"],
    ["DEF", "39"],
    ["CRIT Rate", "7.4%"],
    ["CRIT DMG", "21.8%"],
  ],
}

beforeEach(() => {
  command.mockReset()
})

it("sends only the expected panel text, language and review state to local OCR", async () => {
  command.mockResolvedValue({ status: "ready", index: 0 })
  const scan = await inspectArtifact([target], null, 1)
  expect(scan.status).toBe("ready")
  expect(scan.index).toBe(0)
  expect(command.mock.calls).toHaveLength(1)
  const [name, args] = command.mock.calls[0] ?? []
  expect(name).toBe("inspect_artifact")
  expect(
    Object.keys(args ?? {})
      .sort()
      .join(","),
  ).toBe("apply,english,loginAt,targets")
})

it("rejects an OCR result outside the submitted selection", async () => {
  command.mockResolvedValue({ status: "ready", index: 1 })
  await expect(inspectArtifact([target], null, null)).rejects.toMatchObject({ kind: "protocol" })
})

it("limits read-only panel results to known labels, tile bounds and selection indices", async () => {
  const words: Vocabulary = {
    characters: [target.character],
    slots: [target.slot],
    sets: [target.set],
    mains: [["HP", false, [0]]],
    stats: target.substats,
  }
  const panel = {
    grid: [],
    size: [1920, 1080],
    active: null,
    list: false,
    view: "artifact",
    character: 0,
    slot: 0,
    set: null,
    main: 0,
    stats: [0, 2],
  }
  command.mockResolvedValueOnce(null).mockResolvedValueOnce(panel)
  expect(await readEnhancementPanel(words)).toBeNull()
  expect((await readEnhancementPanel(words))?.stats).toHaveLength(2)
  const [name, args] = command.mock.calls[0] ?? []
  expect(name).toBe("read_enhancement_panel")
  expect(
    Object.keys(args ?? {})
      .sort()
      .join(","),
  ).toBe("delayMs,english,preview,words")
  expect(command).toHaveBeenCalledWith(
    "read_enhancement_panel",
    expect.objectContaining({ preview: false }),
  )
  const rect = [0.1, 0.1, 0.075, 0.14]
  command.mockResolvedValueOnce({ ...panel, list: true, grid: [rect], active: 0 })
  expect((await readEnhancementPanel(words, false, 150))?.active).toBe(0)
  expect(command).toHaveBeenLastCalledWith(
    "read_enhancement_panel",
    expect.objectContaining({ delayMs: 150 }),
  )
  command.mockResolvedValueOnce(null)
  await readEnhancementPanel(words, false, 2500, false, true)
  expect(command).toHaveBeenLastCalledWith(
    "read_enhancement_panel",
    expect.objectContaining({ standby: true, delayMs: 2500, preview: false }),
  )
  const preview = { bounds: [0, 0.1, 0.44, 0.8], width: 1, height: 1, rgba: "EjRW/w==" }
  command.mockResolvedValueOnce({ ...panel, list: true, preview })
  expect((await readEnhancementPanel(words, true))?.preview?.pixels.byteLength).toBe(4)
  command.mockResolvedValueOnce({ ...panel, grid: [rect, rect], preview })
  const partial = await readEnhancementPanel(words, true)
  expect(partial?.list).toBe(false)
  expect(partial?.preview?.pixels.length).toBe(4)
  for (const invalid of [
    { ...panel, preview },
    { ...panel, grid: [rect], preview },
    { ...panel, grid: [rect, rect, rect], preview, view: "unknown" },
    { ...panel, list: true, view: "inventory", preview },
    { ...panel, list: true, preview: { ...preview, rgba: "!!!" } },
    { ...panel, list: true, preview: { ...preview, bounds: [0, 0, 1, 1] } },
    { ...panel, list: true, preview: { ...preview, height: 1101 } },
  ]) {
    command.mockResolvedValueOnce(invalid)
    await expect(readEnhancementPanel(words, true)).rejects.toMatchObject({
      kind: "protocol",
    })
  }
  for (const invalid of [
    { view: "unexpected" },
    { character: -1 },
    { slot: 1 },
    { set: 0.5 },
    { main: 1 },
    { main: -1 },
    { active: 0 },
    { active: -1 },
    { active: 1, grid: [rect] },
    { grid: true },
    { stats: [0, 0, 1] },
    { size: [0, 1080] },
    { list: true, preview },
    { stats: [words.stats.length] },
    { stats: ["0"] },
    { grid: [[0, 0, 0.5, 0.2]] },
    { grid: [[0, 0, -0.1, 0.2]] },
    { grid: [[0, Number.NaN, 0.1, 0.2]] },
    { grid: [[0.1, 0.9, 0.1, 0.2]] },
    { list: 1 },
  ]) {
    command.mockResolvedValue({ ...panel, ...invalid })
    await expect(readEnhancementPanel(words)).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("validates enhancement rows and accepts a whole game frame only for an explicit save", async () => {
  const words: Vocabulary = {
    characters: [],
    slots: ["Flower"],
    sets: ["Sample", "Other"],
    pieces: [["Sample Bloom", ""]],
    mains: [["HP", false, [0]]],
    stats: [],
    rolls: [["ATK", false]],
  }
  const upgrade = { level: 4, mainValue: 1530, rolls: [[0, 19]] }
  const panel = {
    grid: [],
    size: [800, 450],
    active: null,
    list: false,
    view: "enhancement",
    character: null,
    slot: 0,
    set: null,
    main: 0,
    stats: [],
    upgrade,
  }
  command.mockResolvedValueOnce(panel)
  expect((await readEnhancementPanel(words))?.upgrade?.rolls).toHaveLength(1)
  command.mockResolvedValueOnce({ ...panel, set: 0 })
  expect((await readEnhancementPanel(words))?.set).toBe(0)
  const preview = {
    bounds: [0, 0, 1, 1],
    width: 800,
    height: 450,
    rgba: btoa("x".repeat(800 * 450 * 4)),
  }
  const frame = { ...panel, preview }
  command.mockResolvedValueOnce(frame)
  await expect(readEnhancementPanel(words, true)).rejects.toMatchObject({ kind: "protocol" })
  command.mockResolvedValueOnce(frame)
  const full = await readEnhancementPanel(words, true, 0, true)
  expect(full?.preview?.pixels.byteLength).toBe(800 * 450 * 4)
  expect(command).toHaveBeenLastCalledWith(
    "read_enhancement_panel",
    expect.objectContaining({ fullFrame: true }),
  )
  for (const extra of [
    { view: "artifact" },
    { set: 0, slot: null },
    { set: 1 },
    { set: 2 },
    { list: true },
    { upgrade: undefined },
    { upgrade: { ...upgrade, level: 21 } },
    { upgrade: { ...upgrade, rolls: [[1, 7]] } },
    { upgrade: { ...upgrade, rolls: [[0, -1]] } },
    { preview: { ...preview, width: 799 } },
    { preview: { ...preview, bounds: [0, 0.1, 0.44, 0.8] } },
  ]) {
    command.mockResolvedValueOnce({ ...panel, ...extra })
    await expect(readEnhancementPanel(words, true, 0, true)).rejects.toMatchObject({
      kind: "protocol",
    })
  }
})

it("lets the overlay request one PNG without choosing a window or path", async () => {
  command.mockResolvedValueOnce(null).mockResolvedValueOnce("test.png")
  await requestArtifactPng()
  expect(command).toHaveBeenCalledWith("request_artifact_png", undefined)
  expect(await saveArtifactPng("test")).toBe("test.png")
  expect(command).toHaveBeenLastCalledWith("save_artifact_png", { png: "test" })
  for (const path of [undefined, null, "", 42]) {
    command.mockResolvedValueOnce(path)
    await expect(saveArtifactPng("test")).rejects.toMatchObject({ kind: "protocol" })
  }
})

it("checks a single target without sending screen coordinates", async () => {
  const request = {
    words: {
      characters: ["Test"],
      slots: ["Flower"],
      sets: ["Sample"],
      mains: [["HP", false, [0]]],
      stats: target.substats,
    } satisfies Vocabulary,
    candidates: [{ set: 0, main: 0, stats: [0, 1, 2, 3] }],
    target,
    loginAt: 1,
    expires: 20001,
  }
  const panel = {
    view: "artifact",
    grid: [
      [0.02, 0.15, 0.07, 0.14],
      [0.1, 0.15, 0.07, 0.14],
    ],
    active: 0,
    slot: 0,
    main: 0,
    set: 0,
    stats: [0, 1, 2, 3],
    character: null,
    size: [1920, 1080],
    list: true,
  }
  command.mockResolvedValueOnce({ panels: [panel, { ...panel, active: 1 }], found: true })
  expect((await checkArtifactTiles(request)).panels).toHaveLength(2)
  expect(command).toHaveBeenCalledWith("check_artifact_tiles", {
    request: { ...request, english: false },
  })
  for (const invalid of [
    { panels: [] },
    { panels: [panel, panel] },
    { panels: Array(25).fill(panel) },
    { found: "yes" },
    { panels: [{ ...panel, active: null }] },
    { panels: [{ ...panel, list: false }] },
    { panels: [{ ...panel, stats: [0, 1] }] },
  ]) {
    command.mockResolvedValueOnce({ panels: [panel], found: false, ...invalid })
    await expect(checkArtifactTiles(request)).rejects.toMatchObject({ kind: "protocol" })
  }
})
