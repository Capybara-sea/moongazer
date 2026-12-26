// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, describe, expect, it, vi } from "vitest"
import { EMPTY_GEAR } from "@/domain/gear"
import { getGearData, saveGearData } from "@/lib/backend"
import { useGearStore } from "./gearStore"

vi.mock("@/lib/backend", async importOriginal => ({
  ...(await importOriginal<object>()),
  getGearData: vi.fn(async () => null),
  saveGearData: vi.fn(async () => {}),
}))

/** Made-up UIDs. */
const A = 100000001
const B = 200000002

const state = () => useGearStore.getState()
const keep = (key: string) => state().change(data => ({ ...data, kept: [...data.kept, key] }))
/** Lets the saves queued so far finish. */
const settled = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
  useGearStore.setState({
    uid: null,
    data: EMPTY_GEAR,
    status: "idle",
    error: null,
    saveError: null,
  })
  vi.mocked(getGearData)
    .mockReset()
    .mockImplementation(async () => null)
  vi.mocked(saveGearData)
    .mockReset()
    .mockImplementation(async () => {})
})

describe("gearStore", () => {
  it("reads an account's builds and saves each change under its UID", async () => {
    vi.mocked(getGearData).mockImplementation(async () => ({ tiers: [["HuTao"]] }))
    await state().load(A)
    expect(state().data.tiers).toEqual([["HuTao"]])
    keep("HuTao")
    await settled()
    expect(saveGearData).toHaveBeenCalledOnce()
    expect(saveGearData).toHaveBeenCalledWith(A, { version: 1, ...state().data })
    expect(state().data.kept).toEqual(["HuTao"])
  })

  it("saves nothing for a snapshot without a UID shown after an account", async () => {
    await state().load(A)
    await state().load(null)
    expect(state().uid).toBeNull()
    keep("HuTao")
    await settled()
    expect(saveGearData).not.toHaveBeenCalled()
    expect(state().data).toBe(EMPTY_GEAR)
  })

  it("leaves builds that could not be read alone", async () => {
    vi.mocked(getGearData).mockImplementation(async () => {
      throw new Error("made-up failure")
    })
    await state().load(A)
    expect(state().status).toBe("failed")
    keep("HuTao")
    await settled()
    expect(saveGearData).not.toHaveBeenCalled()
  })

  it("forgets a deleted account, and only that one", async () => {
    await state().load(A)
    state().forget(B)
    expect(state().uid).toBe(A)
    state().forget(A)
    expect(state().uid).toBeNull()
    expect(state().status).toBe("idle")
  })
})
