// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { beginHutaoRestore } from "./hutao"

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
