// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, describe, expect, it, vi } from "vitest"
import { checkUpdate, downloadUpdate, installUpdate } from "@/lib/backend"
import { useUpdateStore } from "./updateStore"

vi.mock("@/lib/backend", async original => ({
  ...(await original<typeof import("@/lib/backend")>()),
  checkUpdate: vi.fn(),
  downloadUpdate: vi.fn(),
  installUpdate: vi.fn(),
  onUpdateProgress: vi.fn(async () => () => {}),
}))

const info = {
  version: "0.4.5",
  portable: false,
  updatesEnabled: true,
  updatesInPlace: true,
  testBuild: false,
}
const v7 = { version: "0.4.7", notes: null }
const v8 = { version: "0.4.8", notes: null }

beforeEach(() => {
  vi.clearAllMocks()
  useUpdateStore.setState({ info, route: "github", status: "ready", update: v7, failed: null })
})

describe("a downloaded update", () => {
  it("is kept while the check finds the same version", async () => {
    vi.mocked(checkUpdate).mockResolvedValueOnce(v7)
    await useUpdateStore.getState().check(false)
    expect(downloadUpdate).not.toHaveBeenCalled()
    expect(useUpdateStore.getState()).toMatchObject({ status: "ready", update: v7 })
  })

  it("gives way to a newer version, downloaded in its place", async () => {
    vi.mocked(checkUpdate).mockResolvedValueOnce(v8)
    await useUpdateStore.getState().check(false)
    expect(downloadUpdate).toHaveBeenCalledOnce()
    expect(useUpdateStore.getState()).toMatchObject({ status: "ready", update: v8 })
  })

  it("stays ready when the check fails", async () => {
    vi.mocked(checkUpdate).mockRejectedValueOnce(new Error("offline"))
    await useUpdateStore.getState().check(false)
    expect(useUpdateStore.getState()).toMatchObject({ status: "ready", update: v7 })
  })

  it("is swapped for a newer one found just before installing", async () => {
    vi.mocked(checkUpdate).mockResolvedValueOnce(v8)
    await useUpdateStore.getState().install()
    expect(checkUpdate).toHaveBeenLastCalledWith("github", true)
    expect(downloadUpdate).toHaveBeenCalledOnce()
    expect(installUpdate).toHaveBeenCalledOnce()
    expect(useUpdateStore.getState().update).toEqual(v8)
  })

  it("is not installed when the newer one fails to download", async () => {
    vi.mocked(checkUpdate).mockResolvedValueOnce(v8)
    vi.mocked(downloadUpdate).mockRejectedValueOnce(new Error("reset"))
    await useUpdateStore.getState().install()
    expect(installUpdate).not.toHaveBeenCalled()
    expect(useUpdateStore.getState()).toMatchObject({ status: "error", failed: "download" })
  })

  it("is restarting from the click on, and a second click does nothing", async () => {
    let found: (update: null) => void = () => {}
    vi.mocked(checkUpdate).mockReturnValueOnce(new Promise(resolve => (found = resolve)))
    const first = useUpdateStore.getState().install()
    expect(useUpdateStore.getState().status).toBe("restarting")
    await useUpdateStore.getState().install()
    found(null)
    await first
    expect(checkUpdate).toHaveBeenCalledOnce()
    expect(installUpdate).toHaveBeenCalledOnce()
  })

  it("can be installed again after the install fails, without downloading again", async () => {
    vi.mocked(installUpdate).mockRejectedValueOnce(new Error("busy"))
    await useUpdateStore.getState().install()
    expect(useUpdateStore.getState()).toMatchObject({ status: "error", failed: "install" })
    await useUpdateStore.getState().install()
    expect(downloadUpdate).not.toHaveBeenCalled()
    expect(installUpdate).toHaveBeenCalledTimes(2)
  })

  it("is not installed while a check or a download is under way", async () => {
    for (const status of ["checking", "downloading"] as const) {
      useUpdateStore.setState({ status })
      await useUpdateStore.getState().install()
    }
    expect(checkUpdate).not.toHaveBeenCalled()
    expect(installUpdate).not.toHaveBeenCalled()
  })
})
