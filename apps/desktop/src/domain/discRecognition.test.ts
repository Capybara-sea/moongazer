// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { lang, textFor } from "@/i18n"
import { type DiscPanel, readDiscPanel } from "@/lib/backend/discPanel"
import type { GameGear } from "@/lib/backend/games"
import { BackendError } from "@/lib/backend/shared"
import { catalogDisc, discReader, discScanner, discVocabulary } from "./discRecognition"
import { discValues } from "./discScore"
import { statName } from "./gameProfiles"

vi.mock("@/lib/backend/discPanel", () => ({ readDiscPanel: vi.fn() }))

function piece(input: Partial<GameGear> = {}): GameGear {
  return catalogDisc({
    set: "WoodpeckerElectro",
    slot: "5",
    main: "fire_dmg_",
    mainValue: null,
    level: 15,
    rarity: "4",
    stats: [
      { key: "crit_rate_", value: 2 },
      { key: "crit_dmg_", value: 1 },
      { key: "pen", value: 4 },
      { key: "def_", value: 2 },
    ],
    owner: "Anby",
    ownerUnknown: false,
    locked: false,
    ...input,
  })
}
function stat(key: string, value: number) {
  return { key, value, percent: key.endsWith("_") }
}
function detail(input: Partial<DiscPanel> = {}): DiscPanel {
  return {
    view: "disc",
    action: "equipped",
    wheel: Array(6).fill(undefined),
    bonuses: [],
    slot: "5",
    set: "31000",
    level: 15,
    cap: 15,
    main: stat("fire_dmg_", 30),
    stats: [stat("pen", 36), stat("def_", 9.6), stat("crit_dmg_", 4.8), stat("crit_", 4.8)],
    ...input,
  }
}

it("matches an equipped piece by all rolled values, independent of order and aliases", () => {
  const disc = piece()
  expect(disc.rarity).toBe("S")
  expect(discValues(disc).map(row => row.value)).toEqual([4.8, 4.8, 36, 9.6])
  const reader = discReader([piece({ level: 14 }), piece({ slot: "4" }), disc])
  expect(reader.resolve(detail())).toMatchObject({
    agent: "1011",
    source: "equipped",
    status: "matched",
    index: 2,
  })
  expect(reader.resolve(detail({ main: stat("ice_dmg_", 30) })).index).toBeUndefined()
  expect(reader.resolve(detail({ cap: 12, level: 12 })).index).toBeUndefined()
  expect(reader.resolve(detail({ slot: undefined })).status).toBe("missingSlot")
  expect(reader.resolve(detail({ set: undefined })).status).toBe("missingSet")
})

it("honours displayed main values and does not infer a wearer from scanners", () => {
  const disc = piece({ mainValue: 30, stats: discValues(piece()), ownerUnknown: true })
  const reader = discReader([disc])
  expect(reader.resolve(detail()).index).toBe(0)
  expect(reader.resolve(detail()).agent).toBeUndefined()
  expect(reader.resolve(detail({ main: stat("fire_dmg_", 28) })).status).toBe("absent")
  expect(reader.resolve(detail({ main: stat("fire_dmg", 30) })).status).toBe("absent")
})

it("can use four visible numbers even if Windows OCR dropped a golden label", () => {
  const stats = detail().stats.map((row, i) => (i === 2 ? { ...row, key: undefined } : row))
  const reader = discReader([piece()])
  expect(reader.resolve(detail({ stats, level: undefined })).index).toBe(0)
  expect(reader.resolve(detail({ stats: stats.slice(0, 3) })).index).toBeUndefined()
  expect(reader.resolve(detail({ stats: stats.with(2, stat("crit_", 4.8)) })).index).toBeUndefined()
  expect(reader.resolve(detail({ stats: stats.with(0, stat("pen_", 36)) })).index).toBeUndefined()
})

it("does not pick an identical disc or a three-line subset when a fourth line may be missing", () => {
  const dupe = discReader([piece(), piece({ owner: null })]).resolve(detail())
  expect(dupe.status).toBe("ambiguous")
  expect(dupe.agent).toBeUndefined()
  const rows = [stat("atk", 19), stat("hp", 112), stat("crit_", 2.4)]
  const a = piece({ level: 0, mainValue: 7.5, stats: rows })
  const b = piece({ ...a, stats: rows.concat(stat("anomProf", 9)) })
  const panel = detail({ level: 0, main: stat("fire_dmg_", 7.5), stats: rows })
  expect(discReader([a, b]).resolve(panel).status).toBe("ambiguous")
  expect(discReader([b]).resolve(panel).status).toBe("incomplete")
  expect(discReader([a]).resolve(panel).index).toBe(0)
})

function build(owner: string, sets: string[]) {
  return sets.map((set, i) => piece({ owner, slot: String(i + 1), set }))
}
const layout = ["34300", "34300", "34300", "34200", "34300", "34200"]
it("infers the active Agent from the six sockets even when previewing another Agent's disc", () => {
  const gear = [piece(), ...build("1601", layout)]
  const reader = discReader(gear)
  for (const action of ["candidate", "unknown"] as const) {
    expect(reader.resolve(detail({ action })).agent).toBeUndefined()
    expect(reader.resolve(detail({ action, wheel: layout }))).toMatchObject({
      agent: "1601",
      source: "wheel",
      index: 0,
      status: "matched",
    })
  }
  expect(reader.resolve(detail({ wheel: layout })).status).toBe("conflict")
  const duplicate = [...gear, ...build("1571", layout)]
  expect(
    discReader(duplicate).resolve(detail({ action: "candidate", wheel: layout })).agent,
  ).toBeUndefined()
})
it("distinguishes a matching layout from the same sets worn in a different order", () => {
  const other = layout.with(0, "34200").with(3, "34300")
  const gear = [...build("1601", layout), ...build("1571", other)]
  const reader = discReader(gear)
  const panel = detail({ view: "equipment", action: "unknown", bonuses: ["34300", "34200"] })
  expect(reader.resolve(panel).agent).toBeUndefined()
  expect(reader.resolve({ ...panel, wheel: other }).agent).toBe("1571")
  expect(discReader(gear.slice(0, 6)).resolve(panel).agent).toBe("1601")
  expect(
    discReader(gear.slice(0, 6)).resolve({ ...panel, bonuses: ["34300"] }).agent,
  ).toBeUndefined()
})

it("requires consecutive observations and invalidates a selection or Agent on change", () => {
  const reader = discReader([piece()])
  expect(reader.observe(detail())?.index).toBeUndefined()
  expect(reader.observe(detail())?.index).toBe(0)
  expect(reader.observe(detail({ slot: "4" }))?.index).toBeUndefined()
  expect(reader.observe(detail())?.agent).toBeUndefined()
  expect(reader.observe(null)).toBeUndefined()
  expect(reader.observe(detail())?.index).toBeUndefined()
  expect(reader.observe(detail({ view: "unknown" }))).toBeUndefined()
  const agent = detail({ view: "agent", agent: "1601" })
  expect(reader.observe(agent)?.agent).toBeUndefined()
  expect(reader.observe(agent)?.agent).toBe("1601")
  expect(reader.observe(detail({ action: "candidate" }))?.agent).toBeUndefined()
})

it("uses localized labels with separate PEN and PEN Ratio readings", async () => {
  const { labels } = await discVocabulary(lang, [])
  expect(labels).toContainEqual(["pen", statName("pen")])
  expect(labels).toContainEqual(["pen", statName("pen_")])
})

it.each(["zh", "en"] as const)(
  "finds the game language despite a readable wheel and numbers in %s",
  async initial => {
    const other = initial === "en" ? "zh" : "en"
    const icons = [[1, 2, 3]]
    const scan = discScanner(icons, initial)
    const read = vi.mocked(readDiscPanel).mockReset()
    const partial = detail({ set: undefined, wheel: layout })
    read
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(detail())
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(detail())
    expect(await scan()).toBeNull()
    expect((await scan())?.set).toBeUndefined()
    expect((await scan())?.set).toBeDefined()
    expect((await scan())?.set).toBeUndefined()
    await scan()
    expect(read.mock.calls.map(([, l]) => l)).toEqual([initial, initial, other, other, other])
    const first = read.mock.calls[0]?.[0]
    const second = read.mock.calls[2]?.[0]
    expect(second?.icons).toBe(icons)
    for (const group of ["sets", "agents"] as const) {
      expect(second?.[group].map(([id]) => id)).toEqual(first?.[group].map(([id]) => id))
      expect(second?.[group].every(([, name]) => name.length > 0)).toBe(true)
      expect(second?.[group]).not.toEqual(first?.[group])
    }
    expect(second?.labels).toContainEqual(["crit", textFor(other).games.stats.crit])
  },
)

it("tries the other OCR pack once when the preferred one is unavailable", async () => {
  const scan = discScanner([], "en")
  const read = vi.mocked(readDiscPanel).mockReset()
  const ocr = new BackendError("ocr", "missing")
  read
    .mockRejectedValueOnce(ocr)
    .mockResolvedValueOnce(detail({ view: "unknown" }))
    .mockResolvedValueOnce(detail())
    .mockRejectedValueOnce(ocr)
  expect(await scan()).toBeNull()
  await scan()
  expect((await scan())?.set).toBeDefined()
  await expect(scan()).rejects.toBe(ocr)
  expect(read.mock.calls.map(([, l]) => l)).toEqual(["en", "zh", "zh", "zh"])
})

it("accepts a missing main label for a three-line disc only in a fixed slot", () => {
  const stats = [stat("atk", 19), stat("def", 15), stat("crit_", 2.4)]
  const main = { value: 550, percent: false }
  const disc = piece({ slot: "1", main: "hp", level: 0, mainValue: 550, stats })
  const panel = detail({ slot: "1", level: 0, main, stats })
  const reader = discReader([disc])
  expect(reader.resolve(panel).index).toBe(0)
  expect(reader.resolve({ ...panel, slot: "4" }).status).toBe("incomplete")
  expect(reader.resolve({ ...panel, main: stat("def", 550) }).index).toBeUndefined()
})
