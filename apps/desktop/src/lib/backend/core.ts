// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { call, isNullableString, isOneOf, isRecord, protocolError } from "./shared"

const STATES = ["offline", "ready", "stopping", "unavailable"] as const
export type CoreStatus = { state: (typeof STATES)[number]; error: string | null }
export type CoreSettings = { keepRunning: boolean; status: CoreStatus }

function parseStatus(value: unknown): CoreStatus {
  if (isRecord(value) && isOneOf(STATES, value.state) && isNullableString(value.error)) {
    return { state: value.state, error: value.error }
  }
  throw protocolError("background sync service status")
}

export async function getCoreSettings(): Promise<CoreSettings> {
  const value = await call("core_settings")
  if (isRecord(value) && typeof value.keepRunning === "boolean") {
    return { keepRunning: value.keepRunning, status: parseStatus(value.status) }
  }
  throw protocolError("background sync service settings")
}

export async function setCoreKeepRunning(on: boolean) {
  await call("set_core_keep_running", { on })
}

export async function startCore(): Promise<CoreStatus> {
  return parseStatus(await call("start_core"))
}
