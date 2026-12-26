// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseLauncherStatus } from "@/lib/backend/launcher"
import { gameClient, launchButtonState, uidRegion } from "./gameClient"

describe("servers by UID", () => {
  it("reads the server from the first digit, or the first two of ten", () => {
    const nine = [1, 2, 3, 5, 6, 7, 8, 9].map(d => uidRegion(d * 100_000_000 + 7))
    expect(nine).toEqual([
      "cn_gf01",
      "cn_gf01",
      "cn_gf01",
      "cn_gf01",
      "os_usa",
      "os_euro",
      "os_asia",
      "os_cht",
    ])
    const ten = [16, 17, 18, 19, 15].map(d => uidRegion(d * 100_000_000 + 7))
    expect(ten).toEqual(["os_usa", "os_euro", "os_asia", "os_cht", undefined])
    expect([uidRegion(null), uidRegion(0)]).toEqual([undefined, undefined])
  })

  it("tells the China client from the global one", () => {
    const clients = [100_000_007, 500_000_007, 600_000_007, 1_700_000_007, 0]
    expect(clients.map(gameClient)).toEqual(["cn", "cn", "global", "global", undefined])
  })
})

const one = { path: "D:/YuanShen.exe", silent: false }
const other = { path: "D:/GenshinImpact.exe", silent: false }
const none = { path: null, silent: false }
const both = {
  running: false,
  starwardAvailable: true,
  starwardEnabled: true,
  startedAt: null,
  cn: { candidate: null },
  global: { candidate: null },
  prefs: { cn: one, global: other },
}

describe("game launch button", () => {
  it("follows the displayed account only when both clients are configured", () => {
    for (const uid of [100000001, 180000001, 200000001, 300000001, 500000001])
      expect(launchButtonState(both, uid)).toBe("cn")
    for (const uid of [600000001, 700000001, 800000001, 900000001, 1800000001])
      expect(launchButtonState(both, uid)).toBe("global")
    for (const uid of [null, 0, 400000001, 1000000001, 123])
      expect(launchButtonState(both, uid)).toBe("choose")
    expect(launchButtonState({ ...both, prefs: { cn: one, global: none } }, 800000001)).toBe("cn")
    expect(launchButtonState({ ...both, prefs: { cn: none, global: other } }, null)).toBe("global")
  })
  it("keeps a disabled status in place from launch until exit, even with an unknown UID", () => {
    for (const prefs of [both.prefs, { cn: one, global: none }, { cn: none, global: other }]) {
      const idle = { ...both, prefs }
      const initial = launchButtonState(idle, null, null)
      expect(launchButtonState(idle, null, "cn")).toBe("starting")
      expect(launchButtonState({ ...idle, running: null }, null, "cn")).toBe("starting")
      expect(launchButtonState({ ...idle, running: true }, null, "cn")).toBe("running")
      expect(launchButtonState({ ...idle, running: true }, null, null)).toBe("running")
      expect(launchButtonState(idle, null, null)).toBe(initial)
    }
  })
  it("keeps the running clock without paths and hides the idle control", () => {
    expect(launchButtonState({ ...both, running: null }, 100000001, null)).toBeNull()
    const empty = { ...both, prefs: { cn: none, global: none } }
    expect(launchButtonState({ ...empty, running: true }, null)).toBe("running")
    expect(launchButtonState(empty, null)).toBeNull()
  })
  it("uses the Starward default only while available and respects explicit preferences", () => {
    for (const starward of [null, false, true]) {
      const prefs = { ...both.prefs, starward }
      for (const starwardAvailable of [true, false, true]) {
        const status = parseLauncherStatus({ ...both, prefs, starwardAvailable })
        expect(status.starwardEnabled).toBe(starwardAvailable && starward !== false)
        expect(status.prefs).toEqual(both.prefs)
      }
    }
  })
  it("validates native responses before enabling actions", () => {
    const raw = { ...both, prefs: { ...both.prefs, starward: null } }
    expect(parseLauncherStatus(raw)).toEqual(both)
    expect(() => parseLauncherStatus({ ...raw, starwardAvailable: 1 })).toThrow()
    expect(() => parseLauncherStatus({ ...raw, prefs: { ...raw.prefs, starward: "on" } })).toThrow()
    expect(() => parseLauncherStatus({ ...raw, running: 0 })).toThrow()
    expect(() => parseLauncherStatus({ ...raw, startedAt: "unknown" })).toThrow()
    expect(() => parseLauncherStatus({ ...raw, cn: { candidate: 1 } })).toThrow()
    expect(() => parseLauncherStatus({ ...raw, prefs: { cn: none } })).toThrow()
  })
})
