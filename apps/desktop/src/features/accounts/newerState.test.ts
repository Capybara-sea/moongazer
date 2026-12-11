// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { AccountGroup } from "@/domain/accounts"
import type { Snapshot } from "@/lib/backend"
import { nextViewing } from "./newerState"

const group = (token: number, ...times: number[]): AccountGroup => ({
  uid: 100000000 + token,
  token,
  snapshots: times.map(takenAt => ({ id: takenAt, takenAt, hasRaw: true }) as Snapshot),
})

describe("nextViewing", () => {
  it("watches nothing while the pages follow the newest", () => {
    expect(nextViewing(null, group(1, 3, 2, 1), null)).toBeNull()
    expect(nextViewing(null, null, 1)).toBeNull()
  })

  it("finds nothing newer than when the older snapshot was chosen", () => {
    const chosen = nextViewing(null, group(1, 3, 2, 1), 1)
    expect(chosen?.newer).toBe(false)
    expect(nextViewing(chosen, group(1, 3, 2, 1), 1)).toBe(chosen)
    expect(nextViewing(chosen, group(1, 2, 1), 1)).toBe(chosen)
  })

  it("tells of newer data once per choice", () => {
    const told = nextViewing(nextViewing(null, group(1, 3, 1), 1), group(1, 4, 3, 1), 1)
    expect(told?.newer).toBe(true)
    expect(nextViewing(told, group(1, 5, 3, 1), 1)).toBe(told)
    expect(nextViewing(told, group(1, 5, 3, 1), 3)?.newer).toBe(false)
    expect(nextViewing(told, group(1, 5, 3, 1), null)).toBeNull()
  })

  it("takes no save of the same session for newer data, but its next head row", () => {
    const rows = (...snapshots: [id: number, takenAt: number][]): AccountGroup => ({
      ...group(1),
      snapshots: snapshots.map(
        ([id, takenAt]) => ({ id, takenAt, session: 2, hasRaw: true }) as Snapshot,
      ),
    })
    const chosen = nextViewing(null, rows([-1, 30], [2, 20]), 1)
    const saved = nextViewing(chosen, rows([3, 40], [2, 20]), 1)
    expect(saved?.newer).toBe(false)
    expect(nextViewing(saved, rows([-2, 50], [3, 40], [2, 20]), 1)?.newer).toBe(true)
  })

  it("takes it back once the newer snapshot is deleted, and tells of the next", () => {
    const told = nextViewing(nextViewing(null, group(1, 3, 1), 1), group(1, 4, 3, 1), 1)
    const back = nextViewing(told, group(1, 3, 1), 1)
    expect(back?.newer).toBe(false)
    expect(nextViewing(back, group(1, 5, 3, 1), 1)?.newer).toBe(true)
  })

  it("starts over for another account", () => {
    const chosen = nextViewing(null, group(1, 3, 1), 1)
    expect(nextViewing(chosen, group(2, 9, 1), 1)?.newer).toBe(false)
  })
})
