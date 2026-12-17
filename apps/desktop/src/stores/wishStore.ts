// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { type UgcRecord, ugcItem } from "@/domain/ugcWishes"
import { misfiledIds, rankOf, type WishRecord } from "@/domain/wishes"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { getSyncSettings, setWishAutoRead } from "@/lib/backend/sync"
import {
  type ArchiveDeleteResult,
  deleteWishArchive,
  getWishes,
  getWishUids,
  refileWishes,
  type WishImport,
  type WishProgress,
  type WishReadEnd,
} from "@/lib/backend/wishes"
import { readStored, writeStored } from "@/lib/storage"

const HIDE_EMPTY_KEY = "moongazer:wishes:hideEmpty"
const HIDE_NOVICE_KEY = "moongazer:wishes:hideNovice"

/**
 * What the page says after an import, an export or a fix, until it is closed.
 * `misfiled`: the shown account's records the import found on the wrong
 * character banner. A read ends in a toast.
 */
export type WishNotice =
  | { kind: "import"; results: WishImport[]; uid: number; misfiled: number }
  | { kind: "export"; count: number; path: string }
  | { kind: "refiled"; count: number }
  | { kind: "error"; message: string }

/**
 * The wish history of the account the page shows, read from the database;
 * auto sync's reading of the game's history as it goes; and the page's
 * settings (both pools that can be hidden are, by default).
 */
type WishState = {
  uid: number | null
  /** Accounts with local wish records, including those without a snapshot. */
  wishUids: number[]
  records: WishRecord[]
  /** Miliastra Wonderland's records, oldest first. */
  ugc: UgcRecord[]
  readAt: number | null
  status: "idle" | "loading" | "ready" | "failed"
  error: string | null
  /** A read under way, of any account. */
  progress: WishProgress | null
  notice: WishNotice | null
  /** Null until read. */
  autoRead: boolean | null
  autoReadError: string | null
  hideEmpty: boolean
  hideNovice: boolean
  /** Non-null between a confirmed delete and its definitive backend result. */
  deletingUid: number | null
  deleteArchive: (target: WishArchiveTarget) => Promise<ArchiveDeleteResult>
  /** The pool display popover is open. */
  displayOpen: boolean
  load: (uid: number, again?: boolean) => Promise<void>
  refreshUids: () => Promise<void>
  /** Moves the records some exports wrote as 301 to the second character banner, saved too; how many. */
  refile: () => Promise<number>
  loadAutoRead: () => Promise<void>
  setAutoRead: (on: boolean) => Promise<void>
  setHideEmpty: (on: boolean) => void
  setHideNovice: (on: boolean) => void
  setNotice: (notice: WishNotice | null) => void
  setDisplayOpen: (open: boolean) => void
  onProgress: (progress: WishProgress) => void
  onRead: (end: WishReadEnd) => void
  onLive: (uid: number) => void
}

export type WishArchiveTarget = Pick<WishState, "records" | "ugc"> & { uid: number }

/** Capture the exact two arrays from one successful load; never infer the UID later. */
export function wishArchiveTarget(state: WishState, uid: number): WishArchiveTarget | null {
  if (
    uid !== state.uid ||
    state.status !== "ready" ||
    state.progress !== null ||
    state.deletingUid !== null ||
    state.records.length + state.ugc.length === 0
  )
    return null
  return { uid, records: state.records, ugc: state.ugc }
}

export function sameWishArchive(state: WishState, target: WishArchiveTarget) {
  return (
    state.status === "ready" &&
    state.uid === target.uid &&
    state.records === target.records &&
    state.ugc === target.ugc
  )
}

let wishRequest = 0
let uidRequest = 0

export const useWishStore = create<WishState>((set, get) => ({
  uid: null,
  wishUids: [],
  records: [],
  ugc: [],
  readAt: null,
  status: "idle",
  error: null,
  progress: null,
  notice: null,
  autoRead: null,
  autoReadError: null,
  hideEmpty: readStored(HIDE_EMPTY_KEY) !== "false",
  hideNovice: readStored(HIDE_NOVICE_KEY) !== "false",
  displayOpen: false,
  deletingUid: null,
  async deleteArchive(target) {
    if (get().deletingUid !== null || get().progress !== null) return "reading"
    if (!sameWishArchive(get(), target) || target.records.length + target.ugc.length === 0) {
      return "changed"
    }
    set({ deletingUid: target.uid })
    try {
      const outcome = await deleteWishArchive(
        target.uid,
        target.records.filter(r => !r.live).map(r => r.id),
        target.ugc.map(r => r.id),
      )
      if (outcome === "deleted") {
        // Older reads of the selection/list may still resolve after the transaction.
        ++uidRequest
        const wishUids = get().wishUids.filter(uid => uid !== target.uid)
        if (get().uid === target.uid) {
          ++wishRequest
          set({
            wishUids,
            records: [],
            ugc: [],
            readAt: null,
            status: "ready",
            error: null,
            notice: null,
            displayOpen: false,
          })
        } else {
          set({ wishUids })
        }
        void get().refreshUids()
      } else if (outcome === "changed") {
        if (get().uid === target.uid) void get().load(target.uid, true)
        void get().refreshUids()
      }
      return outcome
    } finally {
      set({ deletingUid: null })
    }
  },
  async load(uid, again = false) {
    if (!again && get().uid === uid && get().status !== "failed") return
    const request = ++wishRequest
    if (get().uid !== uid) {
      set({ uid, records: [], ugc: [], readAt: null, status: "loading", error: null, notice: null })
    }
    try {
      const stored = await getWishes(uid)
      if (request !== wishRequest) return
      const records = stored.records.map(r => ({ ...r, rank: rankOf(r.itemId) }))
      const ugc = stored.ugc.map(r => ({ ...r, rank: r.rank || (ugcItem(r.itemId)?.rank ?? 0) }))
      set({ records, ugc, readAt: stored.readAt, status: "ready", error: null })
    } catch (error) {
      if (request !== wishRequest) return
      set({ status: "failed", error: toBackendError(error).message })
    }
  },
  async refreshUids() {
    const request = ++uidRequest
    try {
      const wishUids = await getWishUids()
      if (request === uidRequest) {
        set({ wishUids })
      }
    } catch (error) {
      if (request === uidRequest) {
        const message = text.withReason(text.hutao.uidsFailed, toBackendError(error).message)
        set({ notice: { kind: "error", message } })
      }
    }
  },
  async refile() {
    const { uid, records } = get()
    const ids = new Set(misfiledIds(records))
    if (uid === null || ids.size === 0) return 0
    const moved = await refileWishes(uid, [...ids])
    if (get().uid === uid) {
      set({ records: get().records.map(r => (ids.has(r.id) ? { ...r, gachaType: 400 } : r)) })
    }
    return moved
  },
  async loadAutoRead() {
    try {
      set({ autoRead: (await getSyncSettings()).wishAutoRead })
    } catch (error) {
      set({ autoReadError: toBackendError(error).message })
    }
  },
  async setAutoRead(on) {
    const before = get().autoRead
    set({ autoRead: on, autoReadError: null })
    try {
      await setWishAutoRead(on)
    } catch (error) {
      set({ autoRead: before, autoReadError: toBackendError(error).message })
    }
  },
  setHideEmpty(on) {
    set({ hideEmpty: on })
    writeStored(HIDE_EMPTY_KEY, String(on))
  },
  setHideNovice(on) {
    set({ hideNovice: on })
    writeStored(HIDE_NOVICE_KEY, String(on))
  },
  setNotice(notice) {
    set({ notice })
  },
  setDisplayOpen(open) {
    set({ displayOpen: open })
  },
  onProgress(progress) {
    set({ progress })
  },
  onRead(end) {
    set({ progress: null })
    const uid = get().uid
    if (uid === end.uid) void get().load(uid, true)
  },
  onLive(uid) {
    if (get().uid === uid) void get().load(uid, true)
  },
}))
