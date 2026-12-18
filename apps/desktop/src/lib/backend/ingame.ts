// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { listen } from "@tauri-apps/api/event"
import { call, isNullableString, isRecord } from "./shared"

export type LockTarget = { guid: string; lock: boolean }
/** How a job ended: `failure` null when every target is done. */
export type IngameFinished = { failure: string | null; changed: string | null }

/**
 * Starts setting each target's lock in the game; the job reports through the listeners below.
 * `order` is the 5-star pieces as the bag lists them, `total` all the account's artifacts.
 */
export async function ingameLock(
  uid: number,
  order: string[],
  total: number,
  targets: LockTarget[],
) {
  await call("ingame_lock", { uid, order, total, targets })
}

export async function ingameCancel() {
  await call("ingame_cancel")
}

/** Each target done, by guid. */
export function onIngameDone(handler: (guid: string) => void) {
  return listen<unknown>("ingame://done", event => {
    if (typeof event.payload === "string") handler(event.payload)
  })
}

export function onIngameFinished(handler: (finished: IngameFinished) => void) {
  return listen<unknown>("ingame://finished", event => {
    const value = event.payload
    if (isRecord(value) && isNullableString(value.failure) && isNullableString(value.changed))
      handler({ failure: value.failure, changed: value.changed })
  })
}
