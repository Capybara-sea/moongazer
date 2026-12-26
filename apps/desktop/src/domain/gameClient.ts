// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Client, LauncherStatus } from "@/lib/backend/launcher"
import type { Region } from "@/lib/backend/notices"

/**
 * The server a UID plays on: its prefix comes before eight account digits. Nine-digit 18… is
 * China, while ten-digit 16…, 17…, 18… and 19… are the additional America, Europe, Asia and
 * TW/HK/MO ranges.
 */
export function uidRegion(uid: number | null): Region | undefined {
  if (uid === null || !Number.isSafeInteger(uid)) return undefined
  switch (Math.floor(uid / 100_000_000)) {
    case 1:
    case 2:
    case 3:
    case 5:
      return "cn_gf01"
    case 6:
    case 16:
      return "os_usa"
    case 7:
    case 17:
      return "os_euro"
    case 8:
    case 18:
      return "os_asia"
    case 9:
    case 19:
      return "os_cht"
  }
}

/** Unknown accounts must not silently launch the wrong client. */
export function gameClient(uid: number | null): Client | undefined {
  const region = uidRegion(uid)
  if (!region) return undefined
  return region === "cn_gf01" ? "cn" : "global"
}

export function launchButtonState(
  status: LauncherStatus,
  uid: number | null,
  launching: Client | null = null,
): Client | "choose" | "starting" | "running" | null {
  const { cn, global } = status.prefs
  if (status.running) return "running"
  if (launching) return "starting"
  if (status.running === null || (!cn.path && !global.path)) return null
  if (cn.path && global.path) return gameClient(uid) ?? "choose"
  return cn.path ? "cn" : "global"
}
