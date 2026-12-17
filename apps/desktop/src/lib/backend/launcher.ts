// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { listen } from "@tauri-apps/api/event"
import {
  call,
  isNullableNumber,
  isNullableString,
  isOneOf,
  isRecord,
  protocolError,
} from "./shared"

export const CLIENTS = ["cn", "global"] as const
export const GAME_FILES = { cn: "YuanShen.exe", global: "GenshinImpact.exe" }
export type Client = (typeof CLIENTS)[number]
type Preference = { path: string | null; silent: boolean }
type Detection = { candidate: string | null }
export type LauncherStatus = {
  prefs: Record<Client, Preference>
  starwardAvailable: boolean
  starwardEnabled: boolean
  cn: Detection
  global: Detection
  running: boolean | null
  startedAt: number | null
}
export type Action =
  | { kind: "pick" | "clear" }
  | { kind: "setSilent"; silent: boolean }
  | { kind: "answer"; candidate: string; save: boolean; silent: boolean }

function preference(value: unknown): value is Preference {
  return isRecord(value) && isNullableString(value.path) && typeof value.silent === "boolean"
}

function detection(value: unknown): value is Detection {
  return isRecord(value) && isNullableString(value.candidate)
}

export function parseLauncherStatus(value: unknown): LauncherStatus {
  if (
    !isRecord(value) ||
    !isRecord(value.prefs) ||
    !preference(value.prefs.cn) ||
    !preference(value.prefs.global) ||
    typeof value.starwardAvailable !== "boolean" ||
    !(value.prefs.starward === null || typeof value.prefs.starward === "boolean") ||
    !detection(value.cn) ||
    !detection(value.global) ||
    !isNullableNumber(value.startedAt) ||
    !(value.running === null || typeof value.running === "boolean")
  ) {
    throw protocolError("launcher status")
  }
  return {
    prefs: { cn: value.prefs.cn, global: value.prefs.global },
    starwardAvailable: value.starwardAvailable,
    starwardEnabled: value.starwardAvailable && value.prefs.starward !== false,
    cn: value.cn,
    global: value.global,
    running: value.running,
    startedAt: value.startedAt,
  }
}

export async function launcherStatus() {
  return parseLauncherStatus(await call("launcher_status"))
}

export async function resetCorruptLauncher() {
  await call("reset_corrupt_launcher")
}

export function onLauncherChange(refresh: () => void) {
  return listen("launcher-changed", refresh)
}

export async function configureGame(client: Client, action: Action) {
  const changed = await call("configure_game", { client, action })
  if (typeof changed !== "boolean") throw protocolError("game configuration")
  return changed
}

export async function setStarward(enabled: boolean) {
  await call("set_starward", { enabled })
}

const GRANT_STATES = ["missing", "outdated", "moved", "ready"] as const
/** Why a launch still asked: the backend's kind, and the folder or Windows' reason with some. */
export type LaunchGrantFailure = { kind: string; message: string | null }
/** Starting the game without the elevation prompt. */
export type LaunchGrant = {
  /** Whether this Windows account can have it. */
  available: boolean
  on: boolean
  /** Null when off, or when it could not be read. */
  state: (typeof GRANT_STATES)[number] | null
  /** Null when the last launch through it worked. */
  failure: LaunchGrantFailure | null
}

function parseGrantFailure(value: unknown): LaunchGrantFailure | null {
  if (value === null) return null
  if (isRecord(value) && typeof value.kind === "string") {
    return { kind: value.kind, message: typeof value.message === "string" ? value.message : null }
  }
  throw protocolError("launch grant failure")
}

export function parseLaunchGrant(value: unknown): LaunchGrant {
  if (
    isRecord(value) &&
    typeof value.available === "boolean" &&
    typeof value.on === "boolean" &&
    (value.state === null || isOneOf(GRANT_STATES, value.state))
  ) {
    return {
      available: value.available,
      on: value.on,
      state: value.state,
      failure: parseGrantFailure(value.failure),
    }
  }
  throw protocolError("launch grant")
}

export async function getLaunchGrant() {
  return parseLaunchGrant(await call("launch_grant"))
}

/** Either way Windows asks the user first. */
export async function setLaunchGrant(on: boolean) {
  await call("set_launch_grant", { on })
}

export async function launchGame(client: Client) {
  const outcome = await call("launch_game", { client })
  if (outcome !== "started" && outcome !== "starwardFailed") throw protocolError("game launch")
  return outcome
}
