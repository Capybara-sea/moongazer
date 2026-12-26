// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, expect, it, vi } from "vitest"
import { flower } from "@/domain/loadouts/fixtures/artifacts"
import { text } from "@/i18n"
import { cancelArtifactInspection } from "@/lib/backend/artifactScreen"
import { checkArtifactTiles, type PanelRead } from "@/lib/backend/enhancement"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { checkScope, stopCheck, tryTileCheck } from "./tileCheck"

vi.mock("@/lib/backend", () => ({ toBackendError: (e: unknown) => e }))
vi.mock("@/lib/backend/artifactScreen", () => ({ cancelArtifactInspection: vi.fn() }))
vi.mock("@/lib/backend/enhancement", () => ({ checkArtifactTiles: vi.fn() }))

const state = useLoadoutStore.getState
const panel: PanelRead = {
  view: "artifact",
  main: 0,
  stats: [0, 1, 2, 3],
  set: 0,
  slot: 0,
  character: null,
  size: [1920, 1080],
  grid: [
    [0.1, 0.1, 0.05, 0.13],
    [0.2, 0.1, 0.05, 0.13],
  ],
  active: 0,
  list: true,
}
const input: Parameters<typeof tryTileCheck>[0] = {
  inventory: [{ ...flower, level: 0, setKey: "BlizzardStrayer" }],
  best: {
    character: "Kaeya",
    index: 0,
    slot: "flower",
    baseline: "worn",
    gain: 4,
    expected: 20,
    current: 10,
    base: 17,
    chance: 0.5,
  },
  guidance: { stable: true, confirmed: false, checked: 1 },
  candidates: [{ set: 0, main: 0, stats: [0, 1, 2, 3] }],
  words: { slots: [], characters: [], sets: [], mains: [], stats: [] },
  loginAt: 1,
}
function arm() {
  state().filter({ overlay: true, tileCheck: { expires: Date.now() + 20000 } })
  checkScope(true, input.best.character)
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(checkArtifactTiles).mockResolvedValue({
    panels: [panel, { ...panel, active: 1 }],
    found: true,
  })
  vi.mocked(cancelArtifactInspection).mockResolvedValue()
  useLoadoutStore.setState(useLoadoutStore.getInitialState(), true)
})

it("opening the overlay never initiates an input pass", async () => {
  state().filter({ overlay: true })
  await tryTileCheck(input)
  expect(checkArtifactTiles).not.toHaveBeenCalled()
})

it("consumes the request once, including when repeated reads overlap", async () => {
  arm()
  const result = tryTileCheck(input)
  expect(state().tileCheck?.running).toBe(true)
  await tryTileCheck(input)
  expect(await result).toHaveLength(2)
  await tryTileCheck(input)
  expect(checkArtifactTiles).toHaveBeenCalledTimes(1)
  expect(state().tileResult).toBe(text.loadouts.tileFound(2))
  expect(state().tileCheck).toBeUndefined()
})

it("requires a live request, a stable scope and a uniquely identifiable target", async () => {
  arm()
  checkScope(false, undefined)
  await tryTileCheck(input)
  arm()
  checkScope(true, "Other")
  await tryTileCheck(input)
  arm()
  await tryTileCheck({ ...input, candidates: [] })
  await tryTileCheck({
    ...input,
    guidance: { ...input.guidance, stable: false },
  })
  await tryTileCheck({
    ...input,
    inventory: [...input.inventory, { ...flower, level: 20, setKey: "BlizzardStrayer" }],
  })
  expect(state().tileCheck).toBeUndefined()
  state().filter({ tileCheck: { character: input.best.character, expires: Date.now() - 1 } })
  await tryTileCheck(input)
  expect(state().tileResult).toBe(text.loadouts.tileTimeout)
  expect(checkArtifactTiles).not.toHaveBeenCalled()
})

it("does not click when the recommendation is already verified", async () => {
  arm()
  await tryTileCheck({ ...input, guidance: { ...input.guidance, confirmed: true } })
  expect(state().tileCheck).toBeUndefined()
  expect(state().tileResult).toBe(text.loadouts.tileFound(1))
  expect(checkArtifactTiles).not.toHaveBeenCalled()
})

it("aborts a pending native check on a store reset", async () => {
  arm()
  const pending = tryTileCheck(input)
  useLoadoutStore.setState(useLoadoutStore.getInitialState(), true)
  expect(await pending).toBeUndefined()
  expect(cancelArtifactInspection).toHaveBeenCalledOnce()
  expect(state().tileResult).toBeUndefined()
})

it("ignores a late reply after stopping and never retries a blocked click", async () => {
  arm()
  const pending = tryTileCheck(input)
  stopCheck("stopped")
  expect(await pending).toBeUndefined()
  expect(cancelArtifactInspection).toHaveBeenCalledOnce()
  expect(state().tileResult).toBe("stopped")
  arm()
  vi.mocked(checkArtifactTiles).mockRejectedValueOnce({ kind: "blocked" })
  await tryTileCheck(input)
  await tryTileCheck(input)
  expect(checkArtifactTiles).toHaveBeenCalledTimes(2)
  expect(state().tileResult).toBe(text.loadouts.tileBlocked)
})
