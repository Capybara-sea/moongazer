// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { call, isNullableString, isRecord, protocolError } from "./shared"

export type Association =
  | { kind: "current" | "missing" | "conflict" }
  | { kind: "repair"; path: string | null }
  | { kind: "otherCopy"; path: string }

export type ProtocolStatus = { association: Association; currentPath: string; portable: boolean }

function isAssociation(value: unknown): value is Association {
  if (!isRecord(value)) return false
  switch (value.kind) {
    case "current":
    case "missing":
    case "conflict":
      return true
    case "repair":
      return isNullableString(value.path)
    case "otherCopy":
      return typeof value.path === "string" && value.path.length > 0
    default:
      return false
  }
}

export async function protocolStatus(): Promise<ProtocolStatus> {
  const value = await call("protocol_status")
  if (
    !isRecord(value) ||
    !isAssociation(value.association) ||
    typeof value.currentPath !== "string" ||
    typeof value.portable !== "boolean"
  ) {
    throw protocolError("protocol registration status")
  }
  return {
    association: value.association,
    currentPath: value.currentPath,
    portable: value.portable,
  }
}

export async function registerProtocol(confirmedPath: string | null) {
  await call("register_protocol", { confirmedPath })
}
