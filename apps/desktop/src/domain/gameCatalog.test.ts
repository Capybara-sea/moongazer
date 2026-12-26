// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import { gameItem, scanNames } from "./gameCatalog"

it("resolves catalog aliases, including the ampersand in the disc name", () => {
  expect(gameItem("zzz", "characters", "Anby").icon).toBe(
    gameItem("zzz", "characters", "1011").icon,
  )
  expect(gameItem("zzz", "weapons", "LunarPleniluna").icon).toBe("Nanoka_zzz_Weapon_B_Common_01")
  expect(gameItem("zzz", "sets", "32700").icon).toBe("Nanoka_zzz_SuitBranch_amp_BladeSong")
  for (const group of ["characters", "weapons", "sets"] as const) {
    expect(
      scanNames("zzz", group).every(([id]) =>
        /^Nanoka_zzz_\w+$/.test(gameItem("zzz", group, id).icon ?? ""),
      ),
    ).toBe(true)
  }
})

it("maps each relic slot to its own artwork", () => {
  for (const [i, slot] of [
    "Head",
    "Hands",
    "Body",
    "Feet",
    "Planar Sphere",
    "LinkRope",
  ].entries()) {
    const id = i < 4 ? "101" : "301"
    expect(gameItem("hsr", "sets", id, slot).icon).toBe(`Nanoka_relic_${id}_${i + 1}`)
  }
  expect(gameItem("hsr", "sets", "301", "PlanarSphere").icon).toBe("Nanoka_relic_301_5")
  expect(gameItem("hsr", "sets", "301", "Head").icon).toBeUndefined()
  expect(gameItem("hsr", "sets", "101", "Link Rope").icon).toBeUndefined()
})

it("never builds icon names from unrecognized imports", () => {
  for (const game of ["hsr", "zzz"] as const) {
    for (const group of ["characters", "weapons", "sets"] as const) {
      for (const key of ["missing", "toString", "Nanoka_banner_zzz", "../path"]) {
        expect(gameItem(game, group, key, "Head").icon).toBeUndefined()
      }
    }
  }
  expect(gameItem("hsr", "sets", "101", "missing").icon).toBeUndefined()
})
