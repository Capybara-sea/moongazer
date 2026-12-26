// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, expect, it, vi } from "vitest"
import { defaultProfile } from "@/domain/loadouts/profiles"
import { getLoadoutData, saveLoadoutData } from "@/lib/backend"
import { writeStored } from "@/lib/storage"
import { useLoadoutStore } from "./loadoutStore"

vi.mock("@/lib/platform", () => ({ WINDOWS: true }))
vi.mock("@/lib/storage", () => ({ readStored: () => null, writeStored: vi.fn() }))
vi.mock("@/lib/backend", () => ({
  getLoadoutData: vi.fn(),
  saveLoadoutData: vi.fn(),
  toBackendError: () => ({ message: "test failure" }),
}))
const get = useLoadoutStore.getState
beforeEach(() => {
  vi.resetAllMocks()
  useLoadoutStore.setState(useLoadoutStore.getInitialState(), true)
  vi.mocked(getLoadoutData).mockResolvedValue(null)
})

it("uses the preview in memory and persists edits in sequence after login", async () => {
  get().edit("Kaeya", defaultProfile("Kaeya"))
  expect(Object.keys(get().settings.overrides)).toHaveLength(1)
  await get().follow(1)
  expect(Object.keys(get().settings.overrides)).toHaveLength(0)
  expect(vi.mocked(saveLoadoutData).mock.calls).toHaveLength(0)
  get().team(["Kaeya"])
  get().edit("Kaeya", defaultProfile("Kaeya"))
  await get().follow(2)
  expect(vi.mocked(saveLoadoutData).mock.calls).toHaveLength(2)
  expect(get().settings.team).toHaveLength(0)
})

it("discards late reads and can retry a failed read", async () => {
  let release: ((value: string) => void) | undefined
  const pending = new Promise<string>(resolve => {
    release = resolve
  })
  vi.mocked(getLoadoutData).mockReturnValueOnce(pending)
  const first = get().follow(1)
  await Promise.resolve()
  await get().follow(2)
  if (!release) throw new Error("missing resolver")
  release(JSON.stringify({ team: ["Kaeya"] }))
  await first
  expect(get().settings.team).toHaveLength(0)
  vi.mocked(getLoadoutData).mockRejectedValueOnce(new Error("test"))
  await get().follow(3)
  expect(get().ready).toBe(false)
  await get().follow(3)
  expect(get().ready).toBe(true)
})

it("starts on the full roster and saves only manual preferences per account", async () => {
  const saved = new Map<number, string>()
  vi.mocked(getLoadoutData).mockImplementation(async uid => saved.get(uid) ?? null)
  vi.mocked(saveLoadoutData).mockImplementation(async (uid, data) => {
    saved.set(uid, JSON.stringify(data))
  })
  await get().follow(1)
  expect(get().view).toBe("roster")
  expect(get().rosterFilter.tier).toBe("all")
  get().filter({
    overlayCharacter: "Kaeya",
    rosterFilter: { tier: "liked", query: "test", ownedOnly: true },
  })
  get().team(["Kaeya"])
  get().edit("Kaeya", defaultProfile("Kaeya"))
  get().setFavorite("Lisa", "liked")
  get().setFavorite("Lisa", "favorite")
  get().setFavorite("Lisa", "favorite")
  expect(get().overlayCharacter).toBe("Kaeya")
  expect(get().character).toBe("")
  get().filter({ view: "character" })
  expect(get().rosterFilter.tier).toBe("liked")
  await get().follow(2)
  expect(get().rosterFilter.query).toBe("")
  expect(get().rosterFilter.tier).toBe("all")
  expect(get().rosterFilter.ownedOnly).toBe(false)
  expect(get().settings.favorites?.Lisa).toBeUndefined()
  expect(saveLoadoutData).toHaveBeenCalledTimes(5)
  await get().follow(1)
  expect(get().settings.favorites?.Lisa).toBe("favorite")
  expect(get().settings.team).toHaveLength(1)
  expect(Object.keys(get().settings.overrides)).toHaveLength(1)
  expect(get().overlayCharacter).toBe("Kaeya")
  get().setFavorite("Lisa", "auto")
  await get().follow(2)
  await get().follow(1)
  expect(Object.keys(get().settings.favorites ?? {})).toHaveLength(0)
})

it("defaults to rotation damage and only keeps a manual objective within an account", async () => {
  expect(get().objective).toBe("byDamage")
  await get().follow(1)
  get().filter({ objective: "byScore", view: "character" })
  get().filter({ view: "apply" })
  expect(get().objective).toBe("byScore")
  await get().follow(2)
  expect(get().objective).toBe("byDamage")
})

it("keeps the search bonus across pages and clears it on account change", async () => {
  await get().follow(1)
  const odetteFilters = { sets: ["Test"], minRecharge: 145, buffs: { atk_: 40.5, stellarDmg: 20 } }
  get().filter({ objective: "byAStar", odetteFilters })
  get().filter({ view: "radar" })
  get().filter({ view: "character" })
  expect(get().odetteFilters).toEqual(odetteFilters)
  await get().follow(2)
  expect(get().objective).toBe("byDamage")
  expect(get().odetteFilters).toEqual({ sets: [], minRecharge: 100, buffs: {} })
  expect(saveLoadoutData).not.toHaveBeenCalled()
})

it("defaults to standby and clears the previous account's overlay details", async () => {
  await get().follow(1)
  expect(get().overlay).toBe(true)
  get().filter({ overlayCharacter: "Test" })
  await get().follow(1)
  expect(get().overlay).toBe(true)
  await get().follow(2)
  expect(get().overlay).toBe(true)
  expect(get().overlayCharacter).toBe("")
  expect(get().overlayCard).toBeUndefined()
  expect(writeStored).not.toHaveBeenCalled()
})

it("remembers a manual opt-out locally, independently of sync and account settings", async () => {
  await get().follow(1)
  get().toggleOverlay()
  expect(writeStored).toHaveBeenCalledWith("moongazer:loadouts:overlay", "off")
  await get().follow(2)
  expect(get().overlay).toBe(false)
  get().toggleOverlay()
  expect(writeStored).toHaveBeenLastCalledWith("moongazer:loadouts:overlay", "on")
  get().filter({ overlay: false, overlayError: "test" })
  expect(writeStored).toHaveBeenCalledTimes(2)
  expect(saveLoadoutData).not.toHaveBeenCalled()
})

it("remembers the pinned character per account without overriding the opt-out", async () => {
  const pinned = "Kaeya"
  await get().follow(1)
  get().filter({ overlayCharacter: pinned })
  get().toggleOverlay()
  await get().follow(2)
  expect(get().overlayCharacter).toBe("")
  expect(vi.mocked(saveLoadoutData).mock.calls).toHaveLength(1)
  vi.mocked(getLoadoutData).mockResolvedValueOnce(JSON.stringify({ pinned }))
  await get().follow(1)
  expect(get().overlay).toBe(false)
  expect(get().overlayCharacter).toBe(pinned)
  expect(get().character).toBe(pinned)
  get().filter({ overlayCharacter: "" })
  expect(get().settings.pinned).toBeUndefined()
  vi.mocked(getLoadoutData).mockResolvedValueOnce(JSON.stringify({ pinned: "invalid" }))
  await get().follow(2)
  expect(get().overlayCharacter).toBe("")
})

it("clears scan data and pending captures when their scope ends", async () => {
  await get().follow(1)
  const counts = { total: 2, alternate: 1, improving: 1, offSet: 0 }
  for (const reset of [
    () => get().filter({ overlay: false }),
    () => get().filter({ overlayCharacter: "Other" }),
    () => get().follow(2),
  ]) {
    get().filter({ overlay: true, overlayCharacter: "Test" })
    get().filter({ shotRequest: { expires: 3000 }, scanCounts: counts, shotError: "test" })
    get().filter({ view: "team" })
    expect(get().shotRequest?.expires).toBe(3000)
    await reset()
    expect(get().shotRequest).toBeUndefined()
    expect(get().scanCounts).toBeUndefined()
    expect(get().shotError).toBeUndefined()
  }
})

it("deduplicates changed pieces without interrupting a review or showing another account", async () => {
  await get().follow(1)
  get().filter({ focus: { item: "mock-original" }, view: "reshape" })
  const batch = {
    at: 1,
    changes: [{ path: ["artifacts", "mock-piece", "level"], before: 0, after: 4, key: null }],
  }
  get().changes(2, batch)
  expect(get().recent.length).toBe(0)
  get().changes(1, batch)
  get().changes(1, { ...batch, at: 2 })
  get().changes(1, batch)
  expect(get().recent.length).toBe(1)
  expect(get().recent[0]?.at).toBe(2)
  expect(get().artifactBatch?.at).toBe(2)
  get().changes(1, {
    at: 3,
    changes: [{ path: ["artifacts", "mock-piece", "lock"], before: false, after: true, key: null }],
  })
  expect(get().artifactBatch?.at).toBe(3)
  expect(get().recent[0]?.at).toBe(2)
  expect(get().focus?.item === "mock-original").toBe(true)
  await get().follow(2)
  expect(get().artifactBatch).toBeUndefined()
  expect(get().recent.length).toBe(0)
  expect(get().focus).toBeUndefined()
})
