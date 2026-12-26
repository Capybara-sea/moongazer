// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { EMPTY_GEAR, type GearData, parseGear } from "@/domain/gear"
import { getGearData, saveGearData, toBackendError } from "@/lib/backend"

/**
 * The artifact builds of the account shown, kept by UID in the database. As the planner: every
 * change is saved at once, and a failed load leaves editing off, so builds that could not be
 * read are never overwritten.
 */
type GearState = {
  uid: number | null
  data: GearData
  status: "idle" | "loading" | "ready" | "failed"
  error: string | null
  saveError: string | null
  /** Reads the builds of the account shown; with no UID, none are shown and none can be saved. */
  load: (uid: number | null) => Promise<void>
  /** The account `uid` was deleted. */
  forget: (uid: number) => void
  change: (edit: (data: GearData) => GearData) => void
}

let saving: Promise<void> = Promise.resolve()
let loading = 0

export const useGearStore = create<GearState>((set, get) => ({
  uid: null,
  data: EMPTY_GEAR,
  status: "idle",
  error: null,
  saveError: null,
  async load(uid) {
    if (get().uid === uid && get().status !== "failed") return
    const request = ++loading
    if (uid === null) {
      set({ uid, data: EMPTY_GEAR, status: "idle", error: null, saveError: null })
      return
    }
    set({ uid, data: EMPTY_GEAR, status: "loading", error: null, saveError: null })
    try {
      await saving
      const saved = await getGearData(uid)
      if (request !== loading) return
      set({ data: parseGear(saved), status: "ready" })
    } catch (error) {
      if (request !== loading) return
      set({ status: "failed", error: toBackendError(error).message })
    }
  },
  forget(uid) {
    if (get().uid === uid) void get().load(null)
  },
  change(edit) {
    const { uid, data, status } = get()
    if (uid === null || status !== "ready") return
    const next = edit(data)
    set({ data: next })
    // One save at a time, so older builds never land after newer ones.
    saving = saving.then(() =>
      saveGearData(uid, { version: 1, ...next }).then(
        () => {
          if (get().uid === uid) set({ saveError: null })
        },
        error => {
          if (get().uid === uid) set({ saveError: toBackendError(error).message })
        },
      ),
    )
  },
}))
