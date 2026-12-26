// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Snapshot } from "@/lib/backend"
import type { Batch } from "@/lib/backend/sync"
import { type Artifact, artifacts } from "./good"
import { type Json, record } from "./json"

export type LiveInventory = { session: number; at: number; items: Artifact[] }

// Changes are keyed by the stable item id. A batch may split a level, its
// substats and the roll history across several fields in any order.
export function updateInventory(
  snapshot: Pick<Snapshot, "session" | "takenAt" | "uid">,
  inventory: Artifact[],
  pending: LiveInventory | undefined,
  uid: number,
  batch: Batch,
): LiveInventory | undefined {
  const { session, at, changes } = batch
  if (!session || session !== snapshot.session || uid !== snapshot.uid || at <= snapshot.takenAt)
    return
  if (!changes.some(c => c.path[0] === "artifacts")) return
  const prior = pending?.session === session && pending.at > snapshot.takenAt ? pending : undefined
  if (prior && at <= prior.at) return
  const pieces = prior?.items ?? inventory
  const byId = new Map(pieces.map(p => [p.guid, p]))
  // Unkeyed or duplicate records can only be reconciled by the full snapshot.
  if (byId.has(undefined) || byId.size !== pieces.length) return
  const edits = new Map<string, Json | null>()
  for (const { path, after } of changes) {
    const [section, guid, field] = path
    if (section !== "artifacts") continue
    if (!guid || path.length > 3) return
    if (!field) {
      if (after === null) edits.set(guid, null)
      else {
        const item = record(after)
        if (!item || item.gi_guid !== guid) return
        edits.set(guid, item)
      }
      continue
    }
    const before = byId.get(guid)
    if (!before) return
    const edited = edits.get(guid) ?? { ...before, gi_guid: guid, gi_rolls: before.rolls }
    edited[field] = after
    edits.set(guid, edited)
  }
  for (const [guid, raw] of edits) {
    if (raw === null) {
      byId.delete(guid)
      continue
    }
    const [item] = artifacts([raw])
    if (!item || item.guid !== guid || !item.rarity) return
    byId.set(guid, item)
  }
  return { session, at, items: [...byId.values()] }
}
