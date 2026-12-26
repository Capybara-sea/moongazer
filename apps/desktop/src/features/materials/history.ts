// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useState } from "react"
import type { TrendPoint } from "@/domain/trend"
import { isHead, toBackendError } from "@/lib/backend"
import { getMaterialHistory, type MaterialCounts } from "@/lib/backend/materials"
import { useCurrentAccount } from "@/stores/accountStore"

export type MaterialHistory =
  | { status: "reading" }
  | { status: "failed"; error: string }
  | {
      status: "ready"
      /** Each key's counts, oldest first; a key just asked for is missing until it is read. */
      points: ReadonlyMap<string, TrendPoint[]>
      /** How many kept exports the points come from, and the oldest one's time. */
      exports: number
      since: number | undefined
    }

/** What a read was for, and what it found. */
type Read = { ids: string; keys: readonly string[] } & (
  | { rows: MaterialCounts[] }
  | { error: string }
)

const READING: MaterialHistory = { status: "reading" }

/**
 * Reads already made, by the exports and keys asked for: a tile's tip opened
 * again shows at once. New exports change what is asked, so nothing goes stale.
 */
const done = new Map<string, MaterialCounts[]>()
const DONE_KEPT = 64

/**
 * The counts of `keys` in every export the shown account still keeps, and in
 * the export auto sync holds now while it is shown, which no kept snapshot
 * has yet. Read again when the account keeps a new export or other keys are
 * asked for; meanwhile the keys read before stay, so a pin does not blank the
 * others.
 */
export function useMaterialHistory(keys: readonly string[], wait = 0): MaterialHistory {
  const { snapshot, list, account } = useCurrentAccount()
  const ids = list
    .filter(s => !isHead(s) && s.hasRaw)
    .map(s => s.id)
    .join(",")
  const joined = keys.join("\n")
  const [read, setRead] = useState<Read>()

  useEffect(() => {
    let active = true
    const asked = joined === "" ? [] : joined.split("\n")
    if (asked.length === 0 || ids === "") {
      setRead({ ids, keys: asked, rows: [] })
      return
    }
    const id = `${ids}\n${joined}`
    const known = done.get(id)
    if (known) {
      setRead({ ids, keys: asked, rows: known })
      return
    }
    // Each read parses every kept export, so it waits `wait` ms for the asker to stay.
    const timer = setTimeout(() => {
      void getMaterialHistory(ids.split(",").map(Number), asked).then(
        rows => {
          if (done.size >= DONE_KEPT) done.delete(done.keys().next().value ?? "")
          done.set(id, rows)
          if (active) setRead({ ids, keys: asked, rows })
        },
        error => {
          if (active) setRead({ ids, keys: asked, error: toBackendError(error).message })
        },
      )
    }, wait)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [ids, joined, wait])

  // The page's own account: it stays while the next head row, every 15 s while playing, is read.
  const live = snapshot && isHead(snapshot) && account?.materials.size ? snapshot : undefined
  const liveCounts = live ? account?.materials : undefined
  return useMemo((): MaterialHistory => {
    if (read?.ids !== ids) return READING
    if ("error" in read) {
      return read.keys.join("\n") === joined ? { status: "failed", error: read.error } : READING
    }
    const points = new Map<string, TrendPoint[]>()
    for (const key of keys) {
      const i = read.keys.indexOf(key)
      if (i === -1) continue
      const series = read.rows.map(row => ({
        at: row.takenAt,
        id: row.id,
        value: row.counts[i] ?? 0,
      }))
      if (live && liveCounts) {
        series.push({ at: live.takenAt, id: live.id, value: liveCounts.get(key) ?? 0 })
      }
      points.set(key, series)
    }
    if (points.size === 0 && keys.length > 0) return READING
    return { status: "ready", points, exports: read.rows.length, since: read.rows[0]?.takenAt }
  }, [read, ids, joined, keys, live, liveCounts])
}
