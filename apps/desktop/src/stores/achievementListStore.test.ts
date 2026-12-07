// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, describe, expect, it, vi } from "vitest"

describe("whether hidden achievements are shown", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  async function freshStore(stored: Map<string, string>) {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    })
    vi.resetModules()
    return (await import("./achievementListStore")).useAchievementListStore
  }

  it("starts unticked whatever the older keys say", async () => {
    const store = await freshStore(
      new Map([
        ["moongazer:achievements:hideHidden", "off"],
        ["moongazer:achievements:showHidden", "on"],
      ]),
    )
    expect(store.getState().hiddenShown).toBe(false)
  })

  it("is kept under its own key", async () => {
    const stored = new Map<string, string>()
    const store = await freshStore(stored)
    store.getState().setHiddenShown(true)
    expect(stored.get("moongazer:achievements:hiddenShown")).toBe("on")
    expect((await freshStore(stored)).getState().hiddenShown).toBe(true)
  })
})
