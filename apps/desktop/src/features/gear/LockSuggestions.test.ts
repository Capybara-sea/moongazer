// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Artifact } from "@/domain/good"
import { suggestLocks } from "./LockSuggestions"
import type { RankedRow } from "./values"

function ranked(guid: string, value: number, piece: Partial<Artifact> = {}): RankedRow {
  const artifact: Artifact = {
    setKey: "GladiatorsFinale",
    slotKey: "flower",
    level: 20,
    rarity: 5,
    mainStatKey: "hp",
    location: "",
    lock: false,
    substats: [],
    unactivatedSubstats: [],
    astralMark: false,
    elixirCrafted: false,
    guid,
    ...piece,
  }
  return {
    row: { id: Number(guid), artifact, setName: "", upgrades: 0, scores: [value] },
    value,
    best: [],
  }
}

describe("suggestLocks", () => {
  it("locks keepers and unlocks the rest, never equipped, starred or 4-star pieces", () => {
    const rows = [
      ranked("1", 40),
      ranked("2", 36, { lock: true }),
      ranked("3", 10, { lock: true }),
      ranked("4", 10, { lock: true, location: "Furina" }),
      ranked("5", 10, { lock: true, astralMark: true }),
      ranked("6", 50, { rarity: 4 }),
      ranked("7", 20),
    ]
    const { lock, unlock } = suggestLocks(rows, "S")
    expect(lock.map(({ guid }) => guid)).toEqual(["1"])
    expect(unlock.map(({ guid }) => guid)).toEqual(["3"])
  })
})
