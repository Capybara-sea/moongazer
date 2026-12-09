// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { invoke } from "@tauri-apps/api/core"
import { expect, it, vi } from "vitest"
import { protocolStatus, registerProtocol } from "./protocol"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

it.each([
  { kind: "current" },
  { kind: "missing" },
  { kind: "conflict" },
  { kind: "repair", path: null },
  { kind: "otherCopy", path: "old.exe" },
])("reads $kind without writing", async association => {
  const reply = { association, portable: true, currentPath: "current.exe" }
  vi.mocked(invoke).mockResolvedValueOnce(reply)
  await expect(protocolStatus()).resolves.toEqual(reply)
  expect(invoke).toHaveBeenLastCalledWith("protocol_status", undefined)
})

it("rejects a switch without an identifiable old executable", async () => {
  vi.mocked(invoke).mockResolvedValueOnce({
    association: { kind: "otherCopy", path: null },
    portable: true,
    currentPath: "current.exe",
  })
  await expect(protocolStatus()).rejects.toMatchObject({ kind: "protocol" })
})

it.each([null, "confirmed-old.exe"])("sends only the confirmed previous path (%s)", async path => {
  await registerProtocol(path)
  expect(invoke).toHaveBeenLastCalledWith("register_protocol", { confirmedPath: path })
})
