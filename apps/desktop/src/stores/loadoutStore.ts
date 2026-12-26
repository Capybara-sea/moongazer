// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { Artifact, SlotKey } from "@/domain/good"
import { DEFAULT_ODETTE_FILTERS, type OdetteFilters } from "@/domain/loadouts/odetteFilters"
import type { Search } from "@/domain/loadouts/optimize"
import { type Preferences, readSettings, type Settings } from "@/domain/loadouts/profiles"
import { type ArtifactChange, artifactChanges } from "@/domain/loadouts/radar"
import { ALL_CHARACTERS, type Favorite, type RosterFilter } from "@/domain/loadouts/roster"
import type { CandidateCounts, ListShot, ScanReport } from "@/domain/loadouts/scanReport"
import { getLoadoutData, saveLoadoutData, toBackendError } from "@/lib/backend"
import type { OverlayCard } from "@/lib/backend/enhancement"
import type { Batch } from "@/lib/backend/sync"
import { WINDOWS } from "@/lib/platform"
import { readStored, writeStored } from "@/lib/storage"

export const LOADOUT_VIEWS = [
  "roster",
  "character",
  "team",
  "radar",
  "scrap",
  "reshape",
  "apply",
] as const
export type LoadoutView = (typeof LOADOUT_VIEWS)[number]
export type Objective = "byScore" | "byDamage" | "bySets" | "byAStar"
type Filters = {
  view: LoadoutView
  rosterFilter: RosterFilter
  review?: { character: string; pieces: Artifact[]; source: Objective | "team" }
  objective: Objective
  odetteFilters: OdetteFilters
  includeMax: boolean
  character: string
  slot: SlotKey
  search: Search
  radarSlot: string
  radarSet: string
  ownedOnly: boolean
  focus?: { item: string | Artifact; reference?: string }
  overlay: boolean
  overlayCharacter: string
  overlayCard?: OverlayCard
  overlayError?: string
  scanReport?: ScanReport
  scanCounts?: CandidateCounts
  shotRequest?: { expires: number; save?: boolean }
  shot?: ListShot
  shotError?: string
  shotNotice?: string
  tileCheck?: { expires: number; running?: boolean; inGame?: boolean; character?: string }
  tileResult?: string
}
type State = Filters & {
  uid: number | null
  ready: boolean
  error: string | null
  settings: Settings
  recent: ArtifactChange[]
  artifactBatch?: Batch
  follow: (uid: number | null) => Promise<void>
  toggleOverlay: () => void
  setFavorite: (key: string, value: Favorite | "auto") => void
  edit: (key: string, preferences: Preferences | null) => void
  team: (keys: string[]) => void
  filter: (change: Partial<Filters>) => void
  changes: (uid: number, batch: Batch) => void
  clear: () => void
}

let writing: Promise<void> = Promise.resolve()
const overlayKey = "moongazer:loadouts:overlay"
let revision = 0
const empty: Settings = { overrides: {}, team: [] }
const emptyScan = {
  scanReport: undefined,
  scanCounts: undefined,
  shotRequest: undefined,
  shot: undefined,
  shotError: undefined,
  shotNotice: undefined,
}

export const useLoadoutStore = create<State>((set, get) => {
  function save(next: Settings) {
    const { uid, ready } = get()
    if (!ready) return
    set({ settings: next })
    if (uid === null) return
    const generation = revision
    writing = writing.then(async () => {
      try {
        await saveLoadoutData(uid, next)
        if (generation === revision) set({ error: null })
      } catch (error) {
        if (generation === revision) set({ error: toBackendError(error).message })
      }
    })
  }
  return {
    uid: null,
    ready: true,
    error: null,
    settings: empty,
    recent: [],
    view: "roster",
    rosterFilter: ALL_CHARACTERS,
    objective: "byDamage",
    odetteFilters: DEFAULT_ODETTE_FILTERS,
    includeMax: false,
    character: "",
    slot: "flower",
    search: { borrow: false, maxLevel: true },
    radarSlot: "",
    radarSet: "",
    ownedOnly: false,
    overlay: WINDOWS && readStored(overlayKey) !== "off",
    overlayCharacter: "",
    toggleOverlay() {
      const overlay = !get().overlay
      writeStored(overlayKey, overlay ? "on" : "off")
      get().filter({ overlay, overlayError: undefined, overlayCard: undefined })
    },
    async follow(uid) {
      if (uid === get().uid && !get().error) return
      const generation = ++revision
      set({
        uid,
        ready: uid === null,
        settings: empty,
        error: null,
        recent: [],
        artifactBatch: undefined,
        rosterFilter: ALL_CHARACTERS,
        review: undefined,
        objective: "byDamage",
        odetteFilters: DEFAULT_ODETTE_FILTERS,
        overlayCharacter: "",
        overlayCard: undefined,
        overlayError: undefined,
        ...emptyScan,
        tileCheck: undefined,
        tileResult: undefined,
        character: "",
        focus: undefined,
      })
      if (uid === null) return
      try {
        await writing
        const stored = await getLoadoutData(uid)
        if (generation !== revision) return
        const settings = readSettings(stored === null ? null : JSON.parse(stored))
        const pinned = settings.pinned ?? ""
        set({ settings, ready: true, overlayCharacter: pinned, character: pinned })
      } catch (error) {
        if (generation === revision) set({ error: toBackendError(error).message })
      }
    },
    setFavorite(key, value) {
      const { settings } = get()
      const favorites = { ...settings.favorites }
      if ((favorites[key] ?? "auto") === value) return
      if (value === "auto") delete favorites[key]
      else favorites[key] = value
      save({ ...settings, favorites })
    },
    edit(key, preferences) {
      const { settings } = get()
      const overrides = { ...settings.overrides }
      if (preferences) overrides[key] = preferences
      else delete overrides[key]
      save({ ...settings, overrides })
    },
    team(keys) {
      save({ ...get().settings, team: keys })
    },
    filter(change) {
      const pinned = change.overlayCharacter
      const updated = pinned !== undefined && pinned !== get().overlayCharacter
      const reset = change.overlay === false || updated
      set(reset ? { ...emptyScan, ...change } : change)
      if (updated) save({ ...get().settings, pinned: pinned || undefined })
    },
    changes(uid, batch) {
      if (get().uid !== uid) return
      if (batch.at <= (get().artifactBatch?.at ?? 0)) return
      const changes = batch.changes.filter(c => c.path[0] === "artifacts" && c.path[1])
      if (!changes.length) return
      const artifactBatch = { ...batch, changes }
      const rows = artifactChanges(batch)
      if (!rows.length) {
        set({ artifactBatch })
        return
      }
      const changed = new Set(rows.map(row => row.guid))
      const recent = [...rows, ...get().recent.filter(row => !changed.has(row.guid))].slice(0, 40)
      set({ recent, artifactBatch })
    },
    clear: () => set({ recent: [], artifactBatch: undefined, focus: undefined }),
  }
})
