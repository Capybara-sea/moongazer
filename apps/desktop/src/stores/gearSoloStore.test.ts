// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { BUNDLED_PRESETS, EMPTY_GEAR, setPresets } from "@/domain/gear"
import { askSolo } from "@/domain/gearAsk"
import { packSolo } from "@/domain/gearSolo"
import { soloGear } from "@/domain/gearSoloSearch"
import type { Artifact, Character } from "@/domain/good"
import { useGearSoloStore } from "./gearSoloStore"

vi.mock("@/domain/gearAsk", () => ({ askSolo: vi.fn(), askMarks: vi.fn(), endSolo: vi.fn() }))

const HERO: Character = {
  key: "HuTao",
  level: 90,
  ascension: 6,
  constellation: 0,
  talent: { auto: 1, skill: 1, burst: 1 },
}
const MAINS = { flower: "hp", plume: "atk", sands: "atk_", goblet: "atk_", circlet: "atk_" }
/** A snapshot: equal to another, its pieces objects of its own. */
const account = () => ({
  characters: [HERO],
  weapons: [],
  artifacts: Object.entries(MAINS).map(
    ([slotKey, mainStatKey]) =>
      ({
        setKey: "GladiatorsFinale",
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: "HuTao",
        lock: false,
        substats: [{ key: "critRate_", value: 3.9 }],
      }) as Artifact,
  ),
})

it("has the pieces of the latest snapshot, working out again only by other default builds", async () => {
  const options = { lend: false, expected: false }
  const { work } = useGearSoloStore.getState()
  const show = (of: ReturnType<typeof account>) => work("1", of, EMPTY_GEAR, "HuTao", options, [])
  const [first, second, third] = [account(), account(), account()]
  const solo = soloGear(first, EMPTY_GEAR, "HuTao", options, [])
  if (!solo) throw new Error("not geared")
  const answer = Promise.resolve(packSolo(solo, first.artifacts))
  vi.mocked(askSolo).mockReturnValue({ answer, stop: vi.fn() })
  const worn = () => useGearSoloStore.getState().solo?.member.worn.map(({ artifact }) => artifact)

  show(first)
  show(second)
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(worn()?.every((piece, index) => piece === second.artifacts[index])).toBe(true)
  show(third)
  expect(worn()?.every((piece, index) => piece === third.artifacts[index])).toBe(true)
  expect(askSolo).toHaveBeenCalledTimes(1)
  setPresets({ ...BUNDLED_PRESETS, version: "next" })
  show(third)
  expect(askSolo).toHaveBeenCalledTimes(2)
  setPresets(BUNDLED_PRESETS)
})
