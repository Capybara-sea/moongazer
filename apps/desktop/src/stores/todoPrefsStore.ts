// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { ACTIVITY_GROUPS, type ActivityGroup } from "@/domain/activities"
import { STANDING_TASKS, type StandingTask } from "@/domain/standingTasks"
import { readStored, writeStored } from "@/lib/storage"

/** What the to-do card leaves out; the same for every account. */
export type Prefs = {
  hideDone: boolean
  hiddenTasks: ReadonlySet<StandingTask>
  hiddenGroups: ReadonlySet<ActivityGroup>
}

const KEYS = {
  hideDone: "moongazer:tasks:hideDone",
  hiddenTasks: "moongazer:tasks:hiddenTasks",
  hiddenGroups: "moongazer:tasks:hiddenGroups",
}

/** The ids of `all` in a stored list; anything else in it is dropped. */
export function parseHidden<T extends string>(stored: string | null, all: readonly T[]): Set<T> {
  let value: unknown
  try {
    value = JSON.parse(stored ?? "[]")
  } catch {
    // Unreadable: nothing hidden.
    return new Set()
  }
  const ids: unknown[] = Array.isArray(value) ? value : []
  return new Set(all.filter(id => ids.includes(id)))
}

function readPrefs(): Prefs {
  return {
    hideDone: readStored(KEYS.hideDone) === "true",
    hiddenTasks: parseHidden(readStored(KEYS.hiddenTasks), STANDING_TASKS),
    hiddenGroups: parseHidden(readStored(KEYS.hiddenGroups), ACTIVITY_GROUPS),
  }
}

/** Read once and shared, so the home page's count follows the to-do card's switches. */
const usePrefsStore = create<{ prefs: Prefs }>(() => ({ prefs: readPrefs() }))

function changePrefs(next: Prefs) {
  usePrefsStore.setState({ prefs: next })
  writeStored(KEYS.hideDone, String(next.hideDone))
  writeStored(KEYS.hiddenTasks, JSON.stringify([...next.hiddenTasks]))
  writeStored(KEYS.hiddenGroups, JSON.stringify([...next.hiddenGroups]))
}

/** The to-do card's preferences, saved in this browser as they change. */
export function useTodoPrefs() {
  return [usePrefsStore(s => s.prefs), changePrefs] as const
}
