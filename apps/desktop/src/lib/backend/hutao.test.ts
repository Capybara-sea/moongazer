// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { beginHutaoRestore, loginHutaoRestore } from "./hutao"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

it("reserves restore attempts in submission order even when a prior request fails", async () => {
  let failFirst = () => {}
  const firstReply = new Promise<void>((_, reject) => {
    failFirst = () => reject({ kind: "canceled" })
  })
  const mockInvoke = vi.mocked(invoke)
  mockInvoke.mockReturnValueOnce(firstReply).mockResolvedValueOnce(undefined)

  const first = beginHutaoRestore("first")
  const failed = expect(first).rejects.toMatchObject({ kind: "canceled" })
  const second = beginHutaoRestore("second")
  await vi.waitFor(() => expect(mockInvoke).toHaveBeenCalledTimes(1))
  expect(mockInvoke).toHaveBeenNthCalledWith(1, "begin_hutao_restore", { attempt: "first" })
  failFirst()
  await failed
  await second
  expect(mockInvoke).toHaveBeenNthCalledWith(2, "begin_hutao_restore", { attempt: "second" })
})

it.each([false, true])(
  "passes only the attempt and account-switch flag (%s) through IPC",
  async forceLogin => {
    const backups = [{ uid: 100000003, itemCount: 53 }]
    const mockInvoke = vi.mocked(invoke).mockResolvedValueOnce(backups)
    await expect(loginHutaoRestore("attempt-a", forceLogin)).resolves.toEqual(backups)
    expect(mockInvoke).toHaveBeenLastCalledWith("login_hutao_restore", {
      attempt: "attempt-a",
      forceLogin,
    })
  },
)

it("propagates OAuth denial and rejects a malformed backup list", async () => {
  vi.mocked(invoke).mockRejectedValueOnce({ kind: "accessDenied" })
  await expect(loginHutaoRestore("denied", true)).rejects.toMatchObject({ kind: "accessDenied" })
  vi.mocked(invoke).mockResolvedValueOnce({ items: [] })
  await expect(loginHutaoRestore("bad-response", false)).rejects.toMatchObject({ kind: "protocol" })
})
