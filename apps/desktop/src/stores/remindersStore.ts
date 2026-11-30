// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import {
  DEFAULT_REMINDERS,
  parseReminderSettings,
  type ReminderSettings,
} from "@/domain/reminderSettings"
import { getRemindersData, saveRemindersData, toBackendError } from "@/lib/backend"

export type ReminderEntry = {
  status: "loading" | "ready" | "failed"
  settings: ReminderSettings
  error: string | null
  saveError: string | null
}

/**
 * Each account's reminder settings, kept by UID in the database and read as
 * they are needed: by the reminders of every account and by the overview's
 * bells. Every change is saved at once; settings that could not be read are
 * never overwritten.
 */
type RemindersState = {
  byUid: Readonly<Record<number, ReminderEntry>>
  load: (uid: number) => Promise<void>
  change: (uid: number, edit: (settings: ReminderSettings) => ReminderSettings) => void
  /** Drops an account's settings read before, as when it is deleted. */
  forget: (uid: number) => void
}

export const useRemindersStore = create<RemindersState>((set, get) => {
  const put = (uid: number, entry: Partial<ReminderEntry>) => {
    const before = get().byUid[uid]
    if (before) set({ byUid: { ...get().byUid, [uid]: { ...before, ...entry } } })
  }
  return {
    byUid: {},
    async load(uid) {
      const before = get().byUid[uid]
      if (before && before.status !== "failed") return
      set({
        byUid: {
          ...get().byUid,
          [uid]: { status: "loading", settings: DEFAULT_REMINDERS, error: null, saveError: null },
        },
      })
      try {
        put(uid, { settings: parseReminderSettings(await getRemindersData(uid)), status: "ready" })
      } catch (error) {
        put(uid, { status: "failed", error: toBackendError(error).message })
      }
    },
    change(uid, edit) {
      const entry = get().byUid[uid]
      if (entry?.status !== "ready") return
      const next = edit(entry.settings)
      put(uid, { settings: next })
      // One save at a time, so an older set never lands after a newer one.
      saving = saving.then(() =>
        saveRemindersData(uid, next).then(
          () => put(uid, { saveError: null }),
          error => put(uid, { saveError: toBackendError(error).message }),
        ),
      )
    },
    forget(uid) {
      const { [uid]: _gone, ...rest } = get().byUid
      set({ byUid: rest })
    },
  }
})

let saving: Promise<void> = Promise.resolve()
