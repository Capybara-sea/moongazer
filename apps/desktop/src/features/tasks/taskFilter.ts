// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { isPending, type TaskRow } from "@/domain/tasks"
import type { Prefs } from "@/stores/todoPrefsStore"

export const TABS = ["all", "standing", "events", "custom"] as const
export type Tab = (typeof TABS)[number]

/** `set` with `id` in or out. */
export function withHidden<T>(set: ReadonlySet<T>, id: T, hidden: boolean) {
  const next = new Set(set)
  if (hidden) next.add(id)
  else next.delete(id)
  return next
}

/** Whether the shown tasks switches have a row on: by its standing task or its event's group. */
export function isShown(row: TaskRow, prefs: Prefs) {
  if (row.kind === "standing") return !prefs.hiddenTasks.has(row.task)
  if (row.kind === "event") return !prefs.hiddenGroups.has(row.group)
  return true
}

const TAB_KINDS = { standing: "standing", events: "event", custom: "custom" } as const

export function inTab(row: TaskRow, tab: Tab) {
  return tab === "all" || row.kind === TAB_KINDS[tab]
}

/** Each tab's rows still to do, of `rows`. */
export function tabCounts(rows: readonly TaskRow[]) {
  const counts: Record<Tab, number> = { all: 0, standing: 0, events: 0, custom: 0 }
  for (const row of rows) {
    if (!isPending(row)) continue
    for (const tab of TABS) if (inTab(row, tab)) counts[tab]++
  }
  return counts
}
