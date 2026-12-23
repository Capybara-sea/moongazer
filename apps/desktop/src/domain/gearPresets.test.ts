// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, describe, expect, it } from "vitest"
import { BUNDLED_PRESETS, goalOf, presetBuilds, presetRole, setPresets } from "./gear"
import { presetsFrom } from "./gearPresets"

const later = new Date(Date.parse(BUNDLED_PRESETS.updatedAt) + 1000).toISOString()
const preset = (more: Record<string, unknown> = {}) => ({
  id: "new",
  set: "GladiatorsFinale",
  mains: { sands: ["atk_"], goblet: ["pyro_dmg_"], circlet: ["critRate_"] },
  weights: { atk: 75, cpct: 100 },
  ...more,
})
const from = (presets: Record<string, unknown>, updatedAt = later) =>
  presetsFrom({ version: "next", updatedAt, presets })
const read = (item: unknown) => from({ HuTao: [preset(), item] }).byCharacter.HuTao?.slice(1)

afterEach(() => setPresets(BUNDLED_PRESETS))

describe("presetsFrom", () => {
  it("reads what came with this version as it is", () => {
    const { byCharacter } = BUNDLED_PRESETS
    expect(from(byCharacter).byCharacter).toEqual(byCharacter)
  })

  it("takes the newer of the server's and those that came with this version", () => {
    const presets = { HuTao: [preset()] }
    expect(from(presets).version).toBe("next")
    for (const time of [BUNDLED_PRESETS.updatedAt, "2026-01-01T00:00:00Z", "soon"]) {
      expect(from(presets, time)).toBe(BUNDLED_PRESETS)
    }
    const same = { version: BUNDLED_PRESETS.version, updatedAt: later, presets }
    expect(presetsFrom(same)).toBe(BUNDLED_PRESETS)
  })

  it("leaves out what it does not know and keeps the rest", () => {
    const mains = { sands: ["atk_", "luck_"], goblet: ["pyro_dmg_"], circlet: ["critRate_"] }
    expect(read(preset({ mains, future: { a: 1 } }))).toEqual([preset()])
    expect(read(preset({ weights: { atk: 75, cpct: 100, luck: 100 } }))).toEqual([preset()])
    expect(read(preset({ tags: ["future", "support", 1, "off-field"] }))).toEqual([
      preset({ tags: ["support", "off-field"] }),
    ])
    for (const tags of [undefined, null, "damage", [], ["future"], { damage: true }]) {
      expect(read(preset({ tags }))).toEqual([preset()])
    }
    for (const bad of [
      preset({ set: "FutureSet" }),
      preset({ mains: { ...mains, goblet: ["luck_dmg_"] } }),
      preset({ mains: { sands: ["atk_"] } }),
      preset({ id: 1 }),
      { ...preset(), weights: undefined },
      null,
    ]) {
      expect(read(bad)).toEqual([])
    }
    expect(read(preset({ erFloorAt: [null, { constellation: 6, note: "" }] }))).toEqual([
      preset({ erFloorAt: [{ constellation: 6 }] }),
    ])
  })

  it("leaves out characters without a build it can use, and an index of only those", () => {
    const only = { HuTao: [preset()], FutureHero: [preset()], Furina: [preset({ set: "x" })] }
    expect(Object.keys(from(only).byCharacter)).toEqual(["HuTao"])
    expect(from({ FutureHero: [preset()] })).toBe(BUNDLED_PRESETS)
  })
})

describe("setPresets", () => {
  it("changes the default builds, what they go by and their roles", () => {
    const [before] = presetBuilds("HuTao")
    const tags = ["damage", "on-field"]
    setPresets(from({ HuTao: [preset({ entry: "x", erFloor: 150, role: "support", tags })] }))
    const builds = presetBuilds("HuTao")
    expect(builds.map(({ id }) => id)).toEqual(["new"])
    expect(goalOf({ key: "HuTao", constellation: 0 }, builds[0])).toMatchObject({
      entry: "x",
      erFloor: 150,
      purpose: "damage",
    })
    expect(presetRole({ id: "new", sets: ["GladiatorsFinale"] })).toBe("support")
    expect(presetBuilds("Furina")).toEqual([])
    setPresets(BUNDLED_PRESETS)
    expect(presetBuilds("HuTao")[0]).toEqual(before)
    expect(presetRole({ id: "new", sets: ["GladiatorsFinale"] })).toBeUndefined()
  })
})
