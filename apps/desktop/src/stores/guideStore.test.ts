// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, describe, expect, it, vi } from "vitest"

const stored = new Map<string, string>()
vi.mock("@/lib/storage", () => ({
  readStored: (key: string) => stored.get(key) ?? null,
  writeStored: (key: string, value: string) => stored.set(key, value),
}))

async function load(lang: "zh" | "en") {
  vi.resetModules()
  vi.doMock("@/i18n", () => ({ lang }))
  return (await import("./guideStore")).useGuideStore.getState
}

describe("guide sources", () => {
  afterEach(() => {
    stored.clear()
    vi.doUnmock("@/i18n")
  })

  it("defaults to the video site and community of the UI language", async () => {
    expect((await load("zh"))().sites).toEqual(["bilibili", "miyoushe"])
    expect((await load("en"))().sites).toEqual(["youtube", "hoyolab"])
  })

  it("remembers every combination across reloads and language changes, including none", async () => {
    const get = await load("zh")
    get().setEnabled("youtube", true)
    expect(get().sites).toEqual(["bilibili", "youtube", "miyoushe"])
    for (const site of get().sites) get().setEnabled(site, false)
    const reloaded = await load("en")
    expect(reloaded().sites).toEqual([])
    reloaded().setEnabled("hoyolab", true)
    reloaded().setEnabled("youtube", true)
    expect((await load("zh"))().sites).toEqual(["youtube", "hoyolab"])
  })
})
