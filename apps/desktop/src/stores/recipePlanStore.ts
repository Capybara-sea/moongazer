// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { record } from "@/domain/json"
import { type Preset, SPECIAL_RECIPES, type Targets } from "@/domain/recipePlan"
import { getRecipePlan, saveRecipePlan, toBackendError } from "@/lib/backend"

type Filters = { query: string; ownedOnly: boolean; shortOnly: boolean }

type Selection = { preset: Preset; targets: Targets }

type RecipePlanState = Filters &
  Selection & {
    uid: number | null
    status: "idle" | "loading" | "ready" | "failed"
    error: string | null
    load: (uid: number | null) => Promise<void>
    retry: () => void
    forget: (uid: number) => void
    setFilters: (filters: Partial<Filters>) => void
    reset: () => void
    setPreset: (preset: Preset) => void
    select: (ids: number[]) => void
    remove: (id: number) => void
    clear: () => void
    setTarget: (id: number, count: number) => void
  }

const filters = { query: "", ownedOnly: false, shortOnly: false }

const empty: Selection = { preset: "520", targets: new Map() }

function readSelection(saved: string | null): Selection {
  if (saved === null) return empty
  const data = record(JSON.parse(saved))
  const preset = data?.preset
  if (
    (preset !== "520" && preset !== "2000" && preset !== "birthday") ||
    !Array.isArray(data?.targets)
  ) {
    throw new Error("invalid recipe plan")
  }
  const targets = new Map<number, number | null>()
  for (const entry of data.targets) {
    if (!Array.isArray(entry)) throw new Error("invalid recipe entry")
    const [id, count] = entry
    if (
      !Number.isSafeInteger(id) ||
      (count !== null && (!Number.isSafeInteger(count) || count < 1 || count > 9999999))
    ) {
      throw new Error("invalid recipe target")
    }
    if (SPECIAL_RECIPES.some(r => r.info.id === id)) targets.set(id, count)
  }
  return { preset, targets }
}

let writing = Promise.resolve()
let revision = 0

/** Finish pending edits before removing an account's settings. */
export function pendingRecipeSaves() {
  return writing
}

export const useRecipePlanStore = create<RecipePlanState>((set, get) => {
  function save(targets: Targets, preset = get().preset) {
    const { uid, status } = get()
    if (status !== "ready") return
    const request = revision
    set({ targets, preset })
    // A quick sequence of picks must reach the database in click order.
    writing = writing.then(async () => {
      try {
        await saveRecipePlan(uid, { preset, targets: [...targets] })
        if (request === revision) set({ error: null })
      } catch (error) {
        if (request === revision) set({ error: toBackendError(error).message })
      }
    })
  }

  return {
    ...filters,
    ...empty,
    uid: null,
    status: "idle",
    error: null,
    async load(uid) {
      const { status } = get()
      if (uid === get().uid && (status === "ready" || status === "loading")) return
      const request = ++revision
      set({ ...filters, ...empty, uid, status: "loading", error: null })
      try {
        await writing
        const saved = await getRecipePlan(uid)
        if (request === revision) set({ ...readSelection(saved), status: "ready" })
      } catch (error) {
        if (request === revision) set({ status: "failed", error: toBackendError(error).message })
      }
    },
    retry() {
      const { uid, status, targets } = get()
      if (status === "failed") void get().load(uid)
      else save(targets)
    },
    forget(uid) {
      if (get().uid !== uid) return
      revision++
      set({ ...empty, uid: null, status: "idle", error: null })
    },
    setFilters: values => set(values),
    reset: () => set(filters),
    setPreset: preset => save(new Map([...get().targets.keys()].map(id => [id, null])), preset),
    select(ids) {
      const next = new Map(get().targets)
      for (const id of ids) if (!next.has(id)) next.set(id, null)
      save(next)
    },
    remove(id) {
      const next = new Map(get().targets)
      next.delete(id)
      save(next)
    },
    clear: () => save(new Map()),
    setTarget: (id, count) => save(new Map(get().targets).set(id, count)),
  }
})
