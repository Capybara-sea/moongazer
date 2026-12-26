// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import type { Artifact } from "@/domain/good"
import type { PanelRead } from "@/lib/backend/enhancement"
import { selectUpgrade, upgrades } from "./enhancement"
import { flower, piece, profile } from "./fixtures/artifacts"
import { followCharacter, panelIndex } from "./panel"
import { alternateMain, catalog, defaultProfile } from "./profiles"
import { forecast, pieceScore } from "./score"

const seed = {
  ...flower,
  rolls: undefined,
  level: 0,
  substats: [
    { key: "critRate_", value: 3.89 },
    { key: "critDMG_", value: 7.77 },
    { key: "atk_", value: 5.83 },
    { key: "def", value: 23 },
  ],
}
const settings = {
  team: [],
  overrides: {
    Kaeya: profile,
    Jean: { ...profile, weights: { def: 100, hp_: 100 } },
  },
}
function rank(artifacts: Artifact[], borrow = false) {
  return upgrades({ artifacts, characters: Object.keys(settings.overrides), settings, borrow })
}

describe("enhancement priorities", () => {
  it("integrates the positive tail even if the average misses the benchmark", () => {
    const last = { ...seed, level: 16 }
    const current = pieceScore(last, profile.weights)
    const target = current + 7
    const distribution = forecast(last, profile.weights, target)
    const top = (10 * 100 * 6.6) / 850
    expect(distribution?.expected).toBeLessThan(target)
    expect(distribution?.chance).toBeCloseTo(2 / 16)
    expect(distribution?.gain).toBeCloseTo(((top - 7) * 2) / 16)
  })

  it("compares against the strongest available finished piece and excludes other owners", () => {
    const worn = { ...piece("flower", "A", 7.77), location: "Kaeya" }
    const ready = piece("flower", "A", 23.31)
    const taken = { ...piece("flower", "A", 77.7), location: "Other" }
    const bag = [worn, ready, taken, seed, { ...seed, location: "Other" }]
    const focus = { character: "Kaeya" }
    const rows = rank(bag)
    const { best } = selectUpgrade(rows, focus)
    expect(best?.index).toBe(3)
    expect(best?.baseline).toBe("available")
    expect(best?.base).toBeCloseTo(pieceScore(ready, profile.weights))
    expect(rows.some(row => row.index === 4)).toBe(false)
    const borrowed = rank(bag, true)
    expect(borrowed.some(row => row.index === 4)).toBe(true)
    const held = selectUpgrade(borrowed, focus)
    expect(held.best).toBeUndefined()
    expect(held.target?.gain).toBe(0)
    expect(held.count).toBe(2)
    expect(selectUpgrade(rank([worn, seed]), focus).best?.baseline).toBe("worn")
  })

  it("credits only future rolls and respects the selected character and slot", () => {
    const cheap = { ...piece("flower", "A", 7.77), location: "Kaeya" }
    const rows = rank([cheap, seed, { ...seed, slotKey: "plume", mainStatKey: "atk" }])
    const focus = { character: "Kaeya", index: 1, slot: "flower" as const }
    const { best, matched } = selectUpgrade(rows, focus)
    expect(matched).toBe(true)
    if (!best) throw new Error("missing fixture")
    expect(best.gain).toBeCloseTo(best.expected - best.current)
    expect(selectUpgrade(rows, { character: "Jean" }).best?.character).toBe("Jean")
    expect(selectUpgrade(rows, { ...focus, slot: "plume" }).best?.index).toBe(2)
    expect(selectUpgrade(rows, { ...focus, slot: "sands" }).count).toBe(0)
    expect(selectUpgrade(rows, { slot: "plume" }).best).toBeUndefined()
    expect(selectUpgrade(rows, { index: 1 }).selected).toBeUndefined()
    expect(selectUpgrade(rows, { character: "Missing" }).best).toBeUndefined()
  })

  it("preserves raw Ysin scores for off-set alternatives and compares like benchmarks", () => {
    const spare = { ...seed, setKey: "B" }
    const reference = piece("flower", "C", 23.31)
    const rows = rank([spare, reference, seed]).filter(row => row.character === "Kaeya")
    expect(rows).toHaveLength(2)
    expect(rows[0]?.index).toBe(2)
    expect(rows[0]?.baseline).toBe("available")
    expect(rows[1]?.offSet).toBe(true)
    const raw = pieceScore(reference, profile.weights)
    expect(rows[0]?.base).toBeCloseTo(raw)
    expect(rows[0]?.chance).toBeCloseTo(rows[1]?.chance ?? -1)
    const predicted = forecast(spare, profile.weights, raw)
    if (!predicted) throw new Error("missing forecast")
    expect(rows[1]?.base).toBeCloseTo(raw)
    expect(rows[1]?.expected).toBeCloseTo(predicted.expected)
    expect(rows[1]?.current).toBeCloseTo(pieceScore(spare, profile.weights))
    expect(rows[1]?.chance).toBeCloseTo(predicted.chance)
    expect(rows[1]?.gain).toBeCloseTo(predicted.gain)
    expect(selectUpgrade(rank([spare]), { character: "Kaeya" }).best?.offSet).toBe(true)
  })

  it("maximizes the displayed gain and uses set preference for scores without a benchmark", () => {
    const weak = {
      ...seed,
      substats: [
        ...seed.substats.slice(0, 1),
        { key: "def_", value: 6.56 },
        { key: "hp_", value: 5.83 },
        { key: "def", value: 23 },
      ],
    }
    const spare = { ...seed, setKey: "B" }
    const focus = { character: "Kaeya", slot: "flower" as const }
    const ready = piece("flower", "A", 38.85)
    const rows = rank([weak, spare, ready]).filter(row => row.character === "Kaeya")
    expect(rows[1]?.chance).toBeGreaterThan(0)
    expect(rows[1]?.chance).toBeLessThan(0.001)
    expect(selectUpgrade(rows, focus).best?.index).toBe(1)
    expect(selectUpgrade(rank([weak, spare]), focus).best?.index).toBe(1)
    const close = {
      ...seed,
      substats: [{ key: "critRate_", value: 3.5 }, ...seed.substats.slice(1)],
    }
    expect(selectUpgrade(rank([spare, close]), focus).best?.index).toBe(1)
    const withReference = rank([spare, close, piece("flower", "A", 23.31)])
    const { best } = selectUpgrade(withReference, focus)
    const onSet = withReference.find(r => r.character === focus.character && r.index === 1)
    if (!best || !onSet) throw new Error("missing comparison")
    expect(best.index).toBe(0)
    expect(best.gain).toBeGreaterThan(onSet.gain)
    expect(best.gain * 0.95).toBeLessThan(onSet.gain)
  })

  it("never recommends a weak on-set goblet over an unbeatable equipped off-set goblet", () => {
    const worn = { ...piece("goblet", "B", 46.62), location: "Kaeya" }
    const other = piece("goblet", "A", 7.77)
    const weak = {
      ...piece("goblet", "A"),
      level: 16,
      substats: [
        { key: "critDMG_", value: 15.54 },
        { key: "hp", value: 239 },
        { key: "def", value: 21 },
        { key: "eleMas", value: 23 },
      ],
    }
    const focus = { character: "Kaeya", slot: "goblet" as const, index: 2 }
    const { best, target, matched } = selectUpgrade(rank([worn, other, weak]), focus)
    expect(target?.baseline).toBe("worn")
    expect(target?.base).toBeCloseTo(pieceScore(worn, profile.weights))
    expect(target?.chance).toBe(0)
    expect(target?.gain).toBe(0)
    expect(best).toBeUndefined()
    expect(matched).toBe(false)
    const alternate = { ...worn, mainStatKey: "atk_" }
    const held = selectUpgrade(rank([alternate, other, weak]), focus)
    expect(held.best).toBeUndefined()
    expect(held.target?.baseline).toBe("worn")
    expect(held.target?.chance).toBe(0)
    expect(
      selectUpgrade(rank([{ ...alternate, location: "" }, other, weak]), focus).best?.chance,
    ).toBe(1)
    expect(selectUpgrade(rank([other, weak]), focus).best?.chance).toBe(1)
  })

  it("does not duplicate pieces across split sets or ignore manual main stats", () => {
    const rows = upgrades({
      artifacts: [
        seed,
        { ...seed, setKey: "B" },
        { ...seed, slotKey: "sands", mainStatKey: "hp_" },
      ],
      characters: ["Test", "Test"],
      settings: { team: [], overrides: { Test: { ...profile, sets: ["A", "B"] } } },
      borrow: false,
    })
    expect(rows).toHaveLength(2)
    expect(rows.some(row => row.offSet)).toBe(false)
  })

  it.skipIf(!catalog)("keeps alternate goblets until the suggested main is manually locked", () => {
    const key = "KamisatoAyaka"
    const inputs = {
      artifacts: ["cryo_dmg_", "atk_", "pyro_dmg_"].map(mainStatKey => ({
        ...seed,
        slotKey: "goblet" as const,
        mainStatKey,
        substats: seed.substats.filter(s => s.key !== "atk_"),
      })),
      characters: [key],
      borrow: false,
    }
    const auto = upgrades({ ...inputs, settings: { overrides: {}, team: [] } })
    expect(auto).toHaveLength(2)
    expect(auto.find(row => row.alternate)?.index).toBe(1)
    const spec = defaultProfile(key)
    const locked = { ...spec, mains: { ...spec.mains, goblet: "cryo_dmg_" } }
    const manual = upgrades({ ...inputs, settings: { overrides: { [key]: locked }, team: [] } })
    expect(manual).toHaveLength(1)
    expect(manual[0]?.index).toBe(0)
  })

  it("only offers weighted CRIT and character-specific goblet alternatives", () => {
    const circlet = { ...piece("circlet"), mainStatKey: "critDMG_" }
    expect(alternateMain(circlet, profile)).toBe(true)
    expect(alternateMain(circlet, { ...profile, weights: { critRate_: 100 } })).toBe(false)
    const atk = { ...profile, mains: { ...profile.mains, goblet: "atk_" } }
    expect(alternateMain(piece("goblet"), atk, "cryo")).toBe(true)
    expect(alternateMain(piece("goblet"), atk, "geo")).toBe(false)
    expect(alternateMain({ ...piece("goblet"), mainStatKey: "atk_" }, profile, "cryo")).toBe(true)
  })

  it("removes maxed, unsuitable and consumed pieces and reorders after an unfavorable roll", () => {
    const first = { ...seed, level: 16 }
    const other = {
      ...seed,
      level: 16,
      substats: seed.substats.map(s => (s.key === "critDMG_" ? { ...s, value: 6.99 } : s)),
    }
    const skipped = [
      { ...seed, level: 20, setKey: "Other" },
      { ...seed, setKey: "Other", location: "Other" },
      { ...seed, mainStatKey: "atk" },
      { ...seed, rarity: 4 },
    ]
    const focus = { character: "Kaeya" }
    expect(rank(skipped)).toHaveLength(0)
    expect(selectUpgrade(rank([first, other]), focus).best?.index).toBe(0)
    const next = rank([{ ...first, level: 20 }, other])
    expect(selectUpgrade(next, focus).best?.index).toBe(1)
    expect(selectUpgrade(rank([{ ...first, level: 20 }]), focus).best).toBeUndefined()
  })
})

describe("read-only selection", () => {
  it("identifies an exact piece without passing its ID or account to OCR", () => {
    const item = { ...seed, guid: "fixture-only", setKey: "BlizzardStrayer" }
    const { words, match } = panelIndex([item], ["Kaeya"])
    const read: PanelRead = {
      view: "artifact",
      size: [1920, 1080],
      grid: [],
      active: null,
      list: false,
      character: 0,
      slot: 0,
      set: 0,
      main: 0,
      stats: words.stats.map((_, i) => i),
    }
    expect(JSON.stringify(words).includes("fixture-only")).toBe(false)
    expect(match(read).index).toBe(0)
    expect(match(read).character).toBe("Kaeya")
    expect(match({ ...read, main: null }).index).toBeUndefined()
    expect(match({ ...read, stats: read.stats.slice(1) }).index).toBeUndefined()
    expect(match({ ...read, slot: 1 }).index).toBeUndefined()
    const duplicate = panelIndex([item, { ...item, guid: "twin", level: 20 }], [])
    expect(duplicate.match(read).index).toBeUndefined()
    const incomplete = panelIndex([item, { ...item, substats: item.substats.slice(0, 3) }], [])
    expect(incomplete.match({ ...read, stats: read.stats.slice(0, 3) }).index).toBeUndefined()
    expect(incomplete.match(read).index).toBe(0)
    expect(duplicate.match(read).ambiguous).toBe(true)
    expect(match({ ...read, set: null }).index).toBeUndefined()
    expect(match({ ...read, slot: null }).index).toBeUndefined()
    expect(match({ ...read, stats: [...read.stats].reverse() }).index).toBe(0)
    expect(match({ ...read, stats: [0, 0, 1, 2] }).index).toBeUndefined()
    expect(JSON.stringify(panelIndex([{ ...item, level: 20 }], ["Kaeya"]).words)).toBe(
      JSON.stringify(words),
    )
    expect(duplicate.candidates("flower")).toHaveLength(2)
    expect(duplicate.candidates("plume")).toHaveLength(0)
    const revealed = panelIndex(
      [
        {
          ...item,
          substats: item.substats.slice(0, 3),
          unactivatedSubstats: item.substats.slice(3),
        },
      ],
      [],
    )
    const [combo] = revealed.candidates("flower")
    if (combo?.pending === undefined) throw new Error("missing pending row")
    expect(revealed.match({ ...read, stats: combo.stats }).index).toBe(0)
    expect(revealed.match({ ...read, stats: [...combo.stats, combo.pending] }).index).toBe(0)
    expect(
      revealed.match({ ...read, stats: [...combo.stats.slice(1), combo.pending] }).index,
    ).toBeUndefined()
  })
})

describe("character page to artifact list", () => {
  const start = followCharacter(undefined, "character", { character: "Anastasya" }, 1000)
  it("keeps the character through a transition, slot changes and enhancement", () => {
    const fade = followCharacter(start.context, "unknown", {}, 1500)
    expect(fade.focus.character).toBe("Anastasya")
    const first = followCharacter(fade.context, "artifact", { index: 0, slot: "flower" }, 2000)
    expect(first.focus.character).toBe("Anastasya")
    expect(first.focus.carried).toBe(true)
    expect(first.focus.index).toBe(0)
    const next = followCharacter(first.context, "artifact", { slot: "plume" }, 4500)
    expect(next.focus.slot).toBe("plume")
    expect(next.focus.index).toBeUndefined()
    expect(next.focus.character).toBe("Anastasya")
    const changed = followCharacter(next.context, "character", { character: "Aino" }, 4900)
    expect(changed.focus.character).toBe("Aino")
    expect(changed.focus.carried).toBeUndefined()
  })

  it("remembers the scope but drops permission for tile checks after a gap", () => {
    for (const view of ["inventory", "character", undefined] as const) {
      const left = followCharacter(start.context, view, {}, 1500)
      const next = followCharacter(left.context, "artifact", { index: 2 }, 1900)
      expect(next.focus.character).toBe("Anastasya")
      expect(next.context?.seenAt).toBeUndefined()
    }
    const late = followCharacter(start.context, "enhancement", {}, 50000)
    expect(late.focus.character).toBe("Anastasya")
    expect(late.context?.seenAt).toBeUndefined()
    expect(
      followCharacter(undefined, "artifact", { index: 0 }, 2000).focus.character,
    ).toBeUndefined()
  })
})
