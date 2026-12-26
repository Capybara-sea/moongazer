// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, expect, it, vi } from "vitest"
import { getRecipePlan, saveRecipePlan } from "@/lib/backend"
import { pendingRecipeSaves, removeWithRecipePlan, useRecipePlanStore } from "./recipePlanStore"

vi.mock("@/lib/backend", () => ({
  getRecipePlan: vi.fn(),
  saveRecipePlan: vi.fn(),
  toBackendError: () => ({ message: "test failure" }),
}))

const state = useRecipePlanStore.getState
function restart() {
  useRecipePlanStore.setState(useRecipePlanStore.getInitialState(), true)
}

beforeEach(async () => {
  await pendingRecipeSaves()
  restart()
  vi.resetAllMocks()
  const saved = new Map<number | null, string>()
  vi.mocked(getRecipePlan).mockImplementation(async uid => saved.get(uid) ?? null)
  vi.mocked(saveRecipePlan).mockImplementation(async (uid, data) => {
    saved.set(uid, JSON.stringify(data))
  })
  await state().load(null)
})

it("preserves edited targets when adding search results and resets them on a preset", () => {
  state().select([1])
  state().setTarget(1, 42)
  state().setFilters({ query: "x", ownedOnly: true, shortOnly: true })
  state().select([1, 2])
  state().reset()
  expect(state()).toMatchObject({ query: "", ownedOnly: false, shortOnly: false })
  expect(state().targets.get(1)).toBe(42)
  state().setPreset("birthday")
  expect(state().targets.get(1)).toBeNull()
  state().remove(2)
  expect(state().targets.size).toBe(1)
  state().clear()
  expect(state().targets.size).toBe(0)
})

it("restores selections, preset and edited targets after restart, without inventory or filters", async () => {
  state().setPreset("birthday")
  state().select([1001, 1003, 1004])
  state().setTarget(1003, 31)
  state().setTarget(1003, 314)
  state().remove(1004)
  state().setFilters({ query: "x", ownedOnly: true })
  await pendingRecipeSaves()
  expect(Object.keys(vi.mocked(saveRecipePlan).mock.lastCall?.[1] ?? {}).sort()).toEqual([
    "preset",
    "targets",
  ])
  restart()
  await state().load(null)
  expect(state().preset).toBe("birthday")
  expect(state().targets.size).toBe(2)
  expect(state().targets.get(1001)).toBeNull()
  expect(state().targets.get(1003)).toBe(314)
  expect(state().query).toBe("")
  expect(state().ownedOnly).toBe(false)
})

it("keeps account selections separate and persists clearing a plan", async () => {
  await state().load(1)
  state().select([1001, 1003])
  await state().load(2)
  expect(state().targets.size).toBe(0)
  state().select([1004])
  await state().load(1)
  expect(state().targets.size).toBe(2)
  state().clear()
  await state().load(2)
  expect(state().targets.has(1004)).toBe(true)
  await state().load(1)
  expect(state().targets.size).toBe(0)
})

it("ignores a late account read and never overwrites a plan that failed to load", async () => {
  let release: ((saved: string) => void) | undefined
  const pending = new Promise<string>(resolve => {
    release = resolve
  })
  vi.mocked(getRecipePlan).mockReturnValueOnce(pending).mockResolvedValueOnce("bad")
  const first = state().load(1)
  await Promise.resolve()
  await state().load(2)
  if (!release) throw new Error("missing resolver")
  release(JSON.stringify({ preset: "2000", targets: [[1001, null]] }))
  await first
  expect(state().status).toBe("failed")
  state().select([1003])
  await pendingRecipeSaves()
  expect(saveRecipePlan).not.toHaveBeenCalled()
  await state().load(2)
  expect(state().status).toBe("ready")
  expect(state().targets.size).toBe(0)
})

it("retries the latest selection after a failed save", async () => {
  vi.mocked(saveRecipePlan).mockRejectedValueOnce(new Error("test"))
  state().select([1001])
  await pendingRecipeSaves()
  expect(state().error).toBeTruthy()
  state().retry()
  await pendingRecipeSaves()
  expect(state().error).toBeNull()
  restart()
  await state().load(null)
  expect(state().targets.size).toBe(1)
})

it("restores a failed write when returning to the account and retries it", async () => {
  await state().load(1)
  vi.mocked(saveRecipePlan).mockRejectedValueOnce(new Error("test"))
  state().setTarget(1001, 42)
  await state().load(2)
  expect(state().error).toBeNull()
  expect(state().targets.size).toBe(0)
  await state().load(1)
  expect(state().error).toBeTruthy()
  expect(state().targets.get(1001)).toBe(42)
  state().retry()
  await pendingRecipeSaves()
  expect(state().error).toBeNull()
  restart()
  await state().load(1)
  expect(state().targets.get(1001)).toBe(42)
  expect(state().error).toBeNull()
})

it("blocks edits through deletion and forgets failed writes of an inactive account", async () => {
  await state().load(1)
  vi.mocked(saveRecipePlan).mockRejectedValueOnce(new Error("test"))
  state().select([1001])
  const removed = removeWithRecipePlan(1, async () => {
    state().setTarget(1001, 4)
    await state().load(2)
    state().select([1003])
    return true
  })
  state().clear()
  expect(await removed).toBe(true)
  await pendingRecipeSaves()
  expect(saveRecipePlan).toHaveBeenCalledTimes(2)
  expect(state().targets.has(1003)).toBe(true)
  await state().load(1)
  expect(state().targets.size).toBe(0)
  expect(state().error).toBeNull()
})

it("allows edits again after a refused or failed deletion", async () => {
  await state().load(1)
  expect(await removeWithRecipePlan(1, async () => false)).toBe(false)
  state().select([1001])
  await expect(
    removeWithRecipePlan(1, async () => {
      throw new Error("test")
    }),
  ).rejects.toThrow("test")
  state().select([1003])
  await pendingRecipeSaves()
  expect(saveRecipePlan).toHaveBeenCalledTimes(2)
  expect(state().targets.size).toBe(2)
})
