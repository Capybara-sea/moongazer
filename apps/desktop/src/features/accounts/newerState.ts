// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type AccountGroup, latestKept } from "@/domain/accounts"
import { isHead } from "@/lib/backend"

/** An older snapshot chosen to view, and whether its account got newer data since. */
export type Viewing = {
  token: number
  selectedId: number
  /** The account's newest snapshot that is no news: its time and session. */
  newestAt: number
  session: number | null
  newer: boolean
}

/** `before` after a change of the account shown, its snapshots or the choice; null following the newest. */
export function nextViewing(
  before: Viewing | null,
  group: AccountGroup | null,
  selectedId: number | null,
): Viewing | null {
  if (!group || selectedId === null) return null
  const newest = latestKept(group)
  const newestAt = newest?.takenAt ?? 0
  const session = newest?.session ?? null
  if (before?.token !== group.token || before.selectedId !== selectedId) {
    return { token: group.token, selectedId, newestAt, session, newer: false }
  }
  // The newer one may be deleted again.
  if (newestAt <= before.newestAt) return before.newer ? { ...before, newer: false } : before
  if (before.newer) return before
  // Leaving the game saves the session's head row as a snapshot, at a later time.
  if (newest && !isHead(newest) && session !== null && session === before.session) {
    return { ...before, newestAt }
  }
  return { ...before, newer: true }
}
