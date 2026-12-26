// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { EnhancementCard } from "@/components/loadouts/EnhancementCard"
import { useAnalysis } from "@/components/loadouts/useAnalysis"
import { SLOTS } from "@/domain/good"
import { type EnhancementInput, upgrades } from "@/domain/loadouts/enhancement"
import { flower, piece } from "@/domain/loadouts/fixtures/artifacts"
import { catalog, defaultProfile } from "@/domain/loadouts/profiles"
import { type Engine, ysinPiece, ysinWeights } from "@/domain/loadouts/ysin"
import { text } from "@/i18n"
import { overlayCard } from "./overlayCard"
import { farmingInput, farmingTime, useFarming } from "./useFarming"

vi.mock("@/lib/route", () => ({ navigate: vi.fn() }))
vi.mock("@/components/loadouts/useAnalysis", () => ({ useAnalysis: vi.fn() }))

const t = text.loadouts
const key = "Odette"
const equipped = SLOTS.map(slot => ({ ...piece(slot, "A", 23.31), location: key }))
const data: EnhancementInput = {
  artifacts: [
    { ...piece("goblet", "B", 31.08), location: "Other" },
    piece("flower", "A", 31.08),
    ...equipped.toReversed(),
  ],
  settings: { team: [], overrides: {} },
  borrow: true,
  characters: [key, "Other"],
}
const local = Object.values(import.meta.glob<Engine>("/src/generated/loadouts/engine.mjs"))[0]

function Preview() {
  const farming = useFarming(data, key)
  const card = overlayCard({
    artifacts: data.artifacts,
    settings: data.settings,
    borrow: data.borrow,
    focus: { character: key },
    pinned: "",
    live: true,
    failed: false,
    rows: [],
    farming,
  })
  return <EnhancementCard card={card} />
}

beforeEach(() => {
  vi.resetAllMocks()
})

it.each([false, true])(
  "shows all five scores, both gains and the scan hint (inGame=%s)",
  inGame => {
    const artifacts = [...equipped, { ...flower, level: 16 }, { ...flower, level: 8 }]
    const input = {
      ...data,
      artifacts,
      characters: [key],
      settings: {
        team: [],
        overrides: {
          [key]: {
            ...defaultProfile(key),
            sets: ["A"],
            weights: { critRate_: 100, critDMG_: 100 },
          },
        },
      },
    }
    const card = overlayCard({
      ...input,
      rows: upgrades(input),
      live: true,
      failed: false,
      pinned: key,
      focus: { slot: "flower", index: 5 },
      selection: "verified",
    })
    card.note = t.tileProgress(2, 5)
    const html = renderToStaticMarkup(<EnhancementCard card={card} inGame={inGame} />)
    expect(html.match(/<th scope="row"/g)).toHaveLength(5)
    expect(html.match(/aria-current="true"/g)).toHaveLength(1)
    expect(html.includes(t.overlayPeak)).toBe(true)
    expect(html.includes(t.overlayTarget)).toBe(true)
    expect(html.includes(t.overlaySelection)).toBe(true)
    expect(html.includes(t.overlayLower("6.6"))).toBe(true)
    expect(html.includes("+9.9")).toBe(true)
    expect(html.includes("+3.3")).toBe(true)
    expect(html.includes(card.note)).toBe(true)
    if (inGame) expect(html.indexOf("<footer")).toBeGreaterThan(html.indexOf(t.overlaySelection))
  },
)

it("keeps the slot, character prompt and scan hints in the in-game waiting bar", () => {
  const card = overlayCard({
    ...data,
    rows: [],
    live: false,
    failed: false,
    pinned: "",
    focus: { slot: "flower" },
  })
  const html = renderToStaticMarkup(<EnhancementCard card={card} inGame />)
  expect(html.includes("<table")).toBe(false)
  expect(html.indexOf("<footer")).toBeGreaterThan(html.indexOf(t.overlayReadHint))
  for (const label of [
    t.overlaySnapshot,
    t.farmSlots.flower,
    t.overlayNeedCharacter,
    t.overlayReadHint,
    t.overlayPinHint,
  ]) {
    expect(html.includes(label)).toBe(true)
  }
})

it("keeps the selected row visible while waiting for the first match in an empty slot ranking", () => {
  const card = overlayCard({
    ...data,
    rows: [],
    live: false,
    failed: false,
    pinned: key,
    focus: { slot: "flower" },
  })
  const html = renderToStaticMarkup(<EnhancementCard card={card} />)
  expect(html.includes(t.overlaySelection)).toBe(true)
  expect(html.includes(t.overlayTarget)).toBe(false)
})

it("uses Ysin's ten drops per day and converts to months or years before rounding", () => {
  for (const invalid of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])
    expect(farmingTime(invalid)).toBe("—")
  expect(farmingTime(1)).toBe(t.farmDays(0.1))
  expect(farmingTime(299)).toBe(t.farmDays(29.9))
  expect(farmingTime(300)).toBe(t.farmMonths(1))
  expect(farmingTime(500)).toBe(t.farmMonths(1.7))
  expect(farmingTime(3649)).toBe(t.farmMonths(12.2))
  expect(farmingTime(3650)).toBe(t.farmYears(1))
  expect(farmingTime(2_000_000, true)).toBe(`≥ ${t.farmYears(547.9)}`)
  expect(farmingTime(2_000_000)).toBe(t.farmYears(547.9))
})

describe.skipIf(!catalog)("equipped farming times", () => {
  it("uses the active character, slot order and saved weights regardless of search filters", () => {
    const spec = defaultProfile(key)
    const override = { ...spec, mains: { ...spec.mains, goblet: "hp_" }, weights: { atk_: 85 } }
    const settings = { ...data.settings, overrides: { [key]: override } }
    const input = farmingInput({ ...data, settings }, key)
    expect(input?.pieces).toHaveLength(5)
    expect(input?.weights).toEqual(ysinWeights(override.weights))
    for (const [i, p] of equipped.entries()) {
      const item = input?.pieces[i]
      expect(item?.pos).toBe(ysinPiece(p).pos)
      expect(item?.subStats.FIGHT_PROP_CRITICAL_HURT).toBe(23.31)
    }
    expect(farmingInput(data, "Unknown")).toBeUndefined()
    const disabled = { ...data.settings, overrides: { [key]: { ...spec, weights: {} } } }
    expect(farmingInput({ ...data, settings: disabled }, key)).toBeUndefined()
  })

  it("uses the current roll values after enhancement without counting a pending line", () => {
    const seed = {
      ...piece(),
      level: 0,
      location: key,
      unactivatedSubstats: [{ key: "atk_", value: 5.83 }],
    }
    const upgraded = {
      ...seed,
      level: 4,
      substats: [...seed.substats, ...seed.unactivatedSubstats],
      unactivatedSubstats: [],
    }
    const before = farmingInput({ ...data, artifacts: [seed] }, key)
    const after = farmingInput({ ...data, artifacts: [upgraded] }, key)
    expect(before?.pieces[0]?.subStats.FIGHT_PROP_ATTACK_PERCENT).toBeUndefined()
    expect(after?.pieces[0]?.subStats.FIGHT_PROP_ATTACK_PERCENT).toBe(5.83)
  })

  it("retains the other slots for an empty, ambiguous or non-five-star slot", () => {
    const main = { ...piece("flower"), location: key }
    for (const other of [
      [],
      [main, main],
      [{ ...main, rarity: 4 }],
      [{ ...main, mainStatKey: "bad" }],
    ]) {
      const artifacts = [...other, ...equipped.slice(1)]
      const result = farmingInput({ ...data, artifacts }, key)
      expect(result?.pieces[0]).toBeNull()
      expect(result?.pieces.filter(Boolean)).toHaveLength(4)
    }
  })

  it.skipIf(!local)(
    "uses Ysin's separate full-build calculation even with unfinished pieces",
    async () => {
      const input = farmingInput(data, key)
      if (!local || !input) throw new Error("missing local rules")
      const engine = await local()
      const full = equipped.map(ysinPiece)
      const { weights, pieces } = input
      const result = engine.farmingRarity(pieces, weights)
      expect(result.total).toBeGreaterThan(0)
      expect(result.total).toBe(engine.buildRarity(full, weights))
      for (const [i, item] of full.entries()) {
        expect(result.slots[i]).toBeCloseTo(engine.finalRarity(item, weights) ?? -1)
      }
      const partial = engine.farmingRarity(pieces.with(2, null), weights)
      expect(partial.total).toBeNull()
      expect(partial.slots[2]).toBeNull()
      expect(partial.slots.filter(Boolean)).toHaveLength(4)
      const early = ysinPiece({ ...piece(), level: 0 })
      const enhanced = engine.farmingRarity(pieces.with(0, early), weights)
      expect(enhanced.total).toBeGreaterThan(0)
      expect(enhanced.total).toBeLessThan(result.total ?? 0)
      expect(enhanced.slots[0]).toBeCloseTo(engine.finalRarity(early, weights) ?? -1)
    },
  )

  it("renders five values and an independent total even with no eligible upgrades", () => {
    vi.mocked(useAnalysis).mockReturnValue({
      kind: "farming",
      slots: [10, 20, 30, 40, 50],
      total: 300,
    })
    const html = renderToStaticMarkup(<Preview />)
    expect(html.includes(t.farmLabel)).toBe(true)
    expect(html.includes(t.farmMonths(1))).toBe(true)
    expect(html.match(/<th scope="row"/g)).toHaveLength(5)
    for (const [i, slot] of SLOTS.entries()) {
      expect(html.includes(t.farmSlots[slot])).toBe(true)
      expect(html.includes(t.farmDays(i + 1))).toBe(true)
    }
    vi.mocked(useAnalysis).mockReturnValue({ kind: "failed" })
    const failed = renderToStaticMarkup(<Preview />)
    expect(failed.includes(t.calcFailed)).toBe(true)
    expect(failed.includes(t.overlayNone)).toBe(true)
    expect(failed.includes(t.farmMonths(1))).toBe(false)
  })
})
