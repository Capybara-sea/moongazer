// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { TIER_COUNT } from "./gear"
import { columnOf, dropInTier, pickOrder, placeInTier, stepInTier, tierOf } from "./gearTiers"

/** Three Pyro characters, one Hydro and one Geo. */
const [HU_TAO, ARLECCHINO, MAVUIKA, FURINA, ZHONGLI] = [
  "HuTao",
  "Arlecchino",
  "Mavuika",
  "Furina",
  "Zhongli",
]

describe("gearTiers", () => {
  it("stands a character in its element's column", () => {
    expect(columnOf(HU_TAO)).toBe("pyro")
    expect(columnOf(FURINA)).toBe("hydro")
    expect(columnOf("NoSuchCharacter")).toBeNull()
  })

  it("picks tier by tier, and by column within a tier", () => {
    const tiers = [[ZHONGLI, FURINA, ARLECCHINO, HU_TAO], [], ["NoSuchCharacter", HU_TAO]]
    expect(pickOrder(tiers)).toEqual([
      ARLECCHINO,
      HU_TAO,
      FURINA,
      ZHONGLI,
      HU_TAO,
      "NoSuchCharacter",
    ])
    expect(pickOrder([])).toEqual([])
  })

  it("puts a character in a tier, after its last or before another", () => {
    const placed = placeInTier([], HU_TAO, 1)
    expect(placed).toHaveLength(TIER_COUNT)
    expect(tierOf(placed, HU_TAO)).toBe(1)
    const two = placeInTier(placed, ARLECCHINO, 1)
    expect(two[1]).toEqual([HU_TAO, ARLECCHINO])
    // From another tier, and before the one named.
    const moved = placeInTier(placeInTier(two, FURINA, 0), FURINA, 1, ARLECCHINO)
    expect(moved[0]).toEqual([])
    expect(moved[1]).toEqual([HU_TAO, FURINA, ARLECCHINO])
    // One that is not in the tier counts as not named.
    expect(placeInTier(two, FURINA, 0, HU_TAO)[0]).toEqual([FURINA])
  })

  it("takes a character out of the tiers", () => {
    const tiers = placeInTier(placeInTier([], HU_TAO, 0), FURINA, 0)
    const out = placeInTier(tiers, HU_TAO, null)
    expect(tierOf(out, HU_TAO)).toBe(-1)
    expect(out[0]).toEqual([FURINA])
  })

  it("lets a character go on another of its cell to pass it", () => {
    const tiers = [[HU_TAO, ARLECCHINO, MAVUIKA], [FURINA]]
    // On the next one: after it. On the one before: before it.
    expect(dropInTier(tiers, HU_TAO, 0, ARLECCHINO)[0]).toEqual([ARLECCHINO, HU_TAO, MAVUIKA])
    expect(dropInTier(tiers, HU_TAO, 0, MAVUIKA)[0]).toEqual([ARLECCHINO, MAVUIKA, HU_TAO])
    expect(dropInTier(tiers, MAVUIKA, 0, HU_TAO)[0]).toEqual([MAVUIKA, HU_TAO, ARLECCHINO])
    // From another tier it goes before the one it is let go on.
    const down = dropInTier([[HU_TAO, ARLECCHINO], [MAVUIKA]], MAVUIKA, 0, ARLECCHINO)
    expect(down).toEqual([[HU_TAO, MAVUIKA, ARLECCHINO], [], [], [], []])
    // On none, or on one of another column or tier: after the tier's last.
    expect(dropInTier(tiers, HU_TAO, 0, null)[0]).toEqual([ARLECCHINO, MAVUIKA, HU_TAO])
    expect(dropInTier(tiers, FURINA, 0, HU_TAO)[0]).toEqual([HU_TAO, ARLECCHINO, MAVUIKA, FURINA])
    expect(dropInTier(tiers, HU_TAO, 1, ARLECCHINO)[1]).toEqual([FURINA, HU_TAO])
  })

  it("moves a character past its neighbour in the column", () => {
    const tiers = [[HU_TAO, FURINA, ARLECCHINO]]
    const later = stepInTier(tiers, HU_TAO, 1)
    expect(pickOrder(later)).toEqual([ARLECCHINO, HU_TAO, FURINA])
    expect(pickOrder(stepInTier(later, HU_TAO, -1))).toEqual([HU_TAO, ARLECCHINO, FURINA])
    // In the middle of three, either way.
    const three = [[HU_TAO, ARLECCHINO, MAVUIKA]]
    expect(stepInTier(three, HU_TAO, 1)[0]).toEqual([ARLECCHINO, HU_TAO, MAVUIKA])
    expect(stepInTier(three, MAVUIKA, -1)[0]).toEqual([HU_TAO, MAVUIKA, ARLECCHINO])
    // One the board does not show is no place to stop at.
    const shown = (key: string) => key !== ARLECCHINO
    expect(stepInTier(three, HU_TAO, 1, shown)[0]).toEqual([ARLECCHINO, MAVUIKA, HU_TAO])
    expect(stepInTier(three, MAVUIKA, -1, shown)[0]).toEqual([MAVUIKA, HU_TAO, ARLECCHINO])
    // The first of its column stays, and so does one that is not ranked.
    expect(stepInTier(tiers, HU_TAO, -1)).toEqual(tiers)
    expect(stepInTier(tiers, ZHONGLI, 1)).toEqual(tiers)
  })
})
