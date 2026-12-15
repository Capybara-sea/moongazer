// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, beforeEach, expect, it, vi } from "vitest"
import {
  configureGame,
  type LauncherStatus,
  launcherStatus,
  launchGame,
  resetCorruptLauncher,
  setStarward,
} from "@/lib/backend/launcher"
import { hasGameClock, useLauncherStore } from "./launcherStore"

vi.mock("@/lib/backend/launcher", async original => ({
  ...(await original<object>()),
  launcherStatus: vi.fn(),
  configureGame: vi.fn(),
  launchGame: vi.fn(),
  resetCorruptLauncher: vi.fn(),
  setStarward: vi.fn(),
}))

const status: LauncherStatus = {
  starwardAvailable: true,
  starwardEnabled: true,
  running: false,
  startedAt: null,
  cn: { candidate: null },
  global: { candidate: null },
  prefs: {
    cn: { path: "D:/YuanShen.exe", silent: false },
    global: { path: "E:/GenshinImpact.exe", silent: false },
  },
}
const get = useLauncherStore.getState
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  useLauncherStore.setState({ ...useLauncherStore.getInitialState(), status }, true)
  vi.mocked(launcherStatus).mockResolvedValue(status)
  vi.mocked(launchGame).mockResolvedValue("started")
})
afterEach(() => {
  vi.useRealTimers()
})

it("only replaces the sidebar connection time when the game clock is visible", () => {
  const running = { ...status, running: true, startedAt: 1234 }
  const empty = { path: null, silent: false }
  expect(hasGameClock({ ...get(), status: running })).toBe(true)
  expect(
    hasGameClock({ ...get(), status: { ...running, prefs: { cn: empty, global: empty } } }),
  ).toBe(true)
  expect(hasGameClock({ ...get(), status: running, loadError: "storage" })).toBe(false)
  for (const hidden of [null, { ...running, running: false }, { ...running, startedAt: null }]) {
    expect(hasGameClock({ ...get(), status: hidden })).toBe(false)
  }
})

it("only allows an explicit reset for corrupt settings and reloads after recovery", async () => {
  vi.mocked(launcherStatus).mockRejectedValueOnce({ kind: "storage" })
  await get().refresh()
  expect(get().loadError).toBe("storage")
  await get().resetCorrupt()
  expect(resetCorruptLauncher).not.toHaveBeenCalled()
  vi.mocked(launcherStatus).mockRejectedValueOnce({ kind: "corrupt" })
  await get().refresh()
  expect(get().loadError).toBe("corrupt")
  expect(resetCorruptLauncher).not.toHaveBeenCalled()
  await get().resetCorrupt()
  expect(resetCorruptLauncher).toHaveBeenCalledOnce()
  expect(get().loadError).toBeNull()
  expect(get().editing).toBe(false)
})

it("stores a single Starward choice and prevents unavailable or concurrent edits", async () => {
  vi.mocked(launcherStatus).mockResolvedValue({ ...status, starwardEnabled: false })
  await Promise.all([get().toggleStarward(false), get().toggleStarward(true)])
  expect(setStarward).toHaveBeenCalledExactlyOnceWith(false)
  expect(get().status?.starwardEnabled).toBe(false)
  vi.mocked(setStarward).mockRejectedValueOnce({ kind: "storage" })
  await get().toggleStarward(true)
  expect(get().status?.starwardEnabled).toBe(false)
  expect(get().editing).toBe(false)
  expect(get().error).toBeTruthy()
  useLauncherStore.setState({
    status: { ...status, starwardAvailable: false, starwardEnabled: false },
  })
  await get().toggleStarward(true)
  expect(setStarward).toHaveBeenCalledTimes(2)
})

it("keeps the game running and the clock intact when Starward dispatch fails", async () => {
  vi.mocked(launchGame).mockResolvedValueOnce("starwardFailed")
  await get().launch("global")
  expect(get().starwardWarning).toBe(true)
  expect(get().launching).toBe("global")
  vi.mocked(launcherStatus).mockResolvedValue({ ...status, running: true, startedAt: 1234 })
  await get().refresh()
  await vi.advanceTimersByTimeAsync(16000)
  expect(hasGameClock(get())).toBe(true)
  expect(get().error).toBeNull()
  expect(get().repair).toBeNull()
  expect(launchGame).toHaveBeenCalledExactlyOnceWith("global")
})

it("blocks duplicate requests and clears the busy state on detection", async () => {
  await Promise.all([get().launch("cn"), get().launch("global")])
  expect(launchGame).toHaveBeenCalledExactlyOnceWith("cn")
  expect(get().launching).toBe("cn")
  expect(get().starwardWarning).toBe(false)
  vi.mocked(launcherStatus).mockResolvedValue({ ...status, running: true })
  await get().refresh()
  expect(get().launching).toBeNull()
  await get().launch("cn")
  expect(launchGame).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(16000)
  expect(get().error).toBeNull()
})

it("ignores a pending timeout refresh after another launch of the same client", async () => {
  let finish!: (value: LauncherStatus) => void
  const delayed = new Promise<LauncherStatus>(resolve => {
    finish = resolve
  })
  await get().launch("cn")
  vi.mocked(launcherStatus).mockReturnValueOnce(delayed)
  await vi.advanceTimersByTimeAsync(15000)
  expect(launcherStatus).toHaveBeenCalledTimes(1)
  vi.mocked(launcherStatus).mockResolvedValueOnce({ ...status, running: true })
  await get().refresh()
  await get().refresh()
  await get().launch("cn")
  finish(status)
  await vi.advanceTimersByTimeAsync(0)
  expect(get().launching).toBe("cn")
  expect(get().error).toBeNull()
  await vi.advanceTimersByTimeAsync(15000)
  expect(get().launching).toBeNull()
  expect(get().error).toBeTruthy()
})

it("recovers if the game exits before the first scan or UAC is cancelled", async () => {
  await get().launch("global")
  await vi.advanceTimersByTimeAsync(15000)
  expect(get().launching).toBeNull()
  expect(get().error).toBeTruthy()
  vi.mocked(launchGame).mockRejectedValueOnce({ kind: "cancelled" })
  await get().launch("global")
  expect(get().launching).toBeNull()
  expect(get().error).toBeNull()
})

it("keeps the original path when repair is cancelled or the wrong file is selected", async () => {
  vi.mocked(launchGame).mockRejectedValueOnce({ kind: "invalidGame" })
  await get().launch("cn")
  expect(get().repair).toBe("cn")
  vi.mocked(configureGame)
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce({ kind: "invalidGame" })
  expect(await get().configure("cn", { kind: "pick" })).toBe(false)
  expect(await get().configure("cn", { kind: "pick" })).toBe(false)
  expect(get().error).toContain("YuanShen.exe")
  expect(get().status).toEqual(status)
  get().closeRepair()
  expect(get().repair).toBeNull()
  expect(launchGame).toHaveBeenCalledTimes(1)
})

it("discards a stale launch status when a newer event has arrived", async () => {
  let finish: (status: LauncherStatus) => void = () => {}
  const pending = new Promise<LauncherStatus>(resolve => {
    finish = resolve
  })
  vi.mocked(launcherStatus)
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce({ ...status, running: true })
  const first = get().refresh()
  await get().refresh()
  finish(status)
  await first
  expect(get().status?.running).toBe(true)
})
