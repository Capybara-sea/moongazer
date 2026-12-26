// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, expect, it, vi } from "vitest"
import type { ListShot } from "@/domain/loadouts/scanReport"
import { text } from "@/i18n"
import { saveArtifactPng } from "@/lib/backend/enhancement"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { analysisPng } from "./scanImage"
import { finishShot, requestPng } from "./useListShot"

vi.mock("@/lib/backend", () => ({ getLoadoutData: vi.fn(), saveLoadoutData: vi.fn() }))
vi.mock("@/lib/backend/enhancement", () => ({ saveArtifactPng: vi.fn() }))
vi.mock("./scanImage", () => ({ analysisPng: vi.fn(() => "png") }))

const state = useLoadoutStore.getState
const image: ListShot = {
  image: { width: 1, height: 1, bounds: [0, 0.1, 0.44, 0.8], pixels: new Uint8ClampedArray(4) },
  rects: [],
  report: {
    at: 1000,
    live: false,
    view: "artifact",
    size: [1920, 1080],
    source: "unknown",
    mismatch: false,
    list: true,
    readSet: false,
    readMain: false,
    statCount: 0,
    selectionRead: false,
    previewScore: false,
    tiles: 0,
    checked: 0,
    ambiguous: false,
    outlines: 0,
    confirmed: false,
  },
}
beforeEach(() => {
  vi.clearAllMocks()
  useLoadoutStore.setState(useLoadoutStore.getInitialState(), true)
  vi.mocked(saveArtifactPng).mockResolvedValue("test.png")
})

function arm() {
  state().filter({ overlay: true })
  requestPng()
  const request = state().shotRequest
  if (!request) throw new Error("Missing screenshot request")
  return request
}

it("ignores button requests when the overlay is off or reviewing a tile", () => {
  requestPng()
  expect(state().shotRequest).toBeUndefined()
  state().filter({ overlay: true, tileCheck: { expires: Date.now() + 1000 } })
  requestPng()
  expect(state().shotRequest).toBeUndefined()
})

it("saves only once per click, retains the matching preview and clears it on scope change", async () => {
  const request = arm()
  requestPng()
  expect(state().shotRequest).toBe(request)
  await finishShot(request, image)
  await finishShot(request, image)
  expect(saveArtifactPng).toHaveBeenCalledTimes(1)
  expect(analysisPng).toHaveBeenCalledTimes(1)
  expect(state().shot?.path).toBe("test.png")
  expect(state().shotNotice).toBe(text.loadouts.scanData.saved)
  state().filter({ overlayCharacter: "Other" })
  expect(state().shot).toBeUndefined()
  expect(state().shotNotice).toBeUndefined()
})

it("keeps ordinary captures in memory and rejects obsolete frames", async () => {
  const expired = { expires: Date.now() - 1, save: true }
  const canceled = arm()
  state().filter({ shotRequest: expired })
  await finishShot(expired, image)
  await finishShot(canceled, image)
  expect(state().shot).toBeUndefined()
  const preview = { expires: Date.now() + 2000 }
  state().filter({ shotRequest: preview })
  requestPng()
  await finishShot(preview, image)
  expect(state().shot).toBe(image)
  expect(saveArtifactPng).not.toHaveBeenCalled()
  state().filter({ overlay: false })
  expect(state().shot).toBeUndefined()
})

it("reports a failed write and never restores an image after closing", async () => {
  vi.mocked(saveArtifactPng).mockRejectedValueOnce(new Error("test"))
  await finishShot(arm(), image)
  expect(state().shotError).toBe(text.loadouts.scanData.saveFailed)
  const saving = finishShot(arm(), image)
  state().filter({ overlay: false })
  await saving
  expect(state().shot).toBeUndefined()
  expect(state().shotNotice).toBeUndefined()
})
