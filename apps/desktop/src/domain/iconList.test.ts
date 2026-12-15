// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { ELEMENT_ICONS } from "@/domain/elements"
import { names } from "@/domain/gameData"
import { allIcons } from "@/domain/iconList"

describe("allIcons", () => {
  const icons = new Set(allIcons())

  it("has every element and every piece of each artifact set", () => {
    for (const icon of Object.values(ELEMENT_ICONS)) expect(icons).toContain(icon)
    for (const set of Object.values(names.artifactSets)) {
      const id = set.icon.match(/^UI_RelicIcon_(\d+)_\d$/)?.[1]
      expect(id).toBeDefined()
      for (const slot of [1, 2, 3, 4, 5]) expect(icons).toContain(`UI_RelicIcon_${id}_${slot}`)
    }
  })

  it("has each Lunar Arcanum's face and art, the back and the background", () => {
    for (const icon of ["UI_RoleCombat_Tarot_01", "UI_RoleCombat_Tarot_22_1"]) {
      expect(icons).toContain(icon)
    }
    expect(icons).toContain("UI_RoleCombat_Tarot_Back")
    expect(icons).toContain("UI_Bg_RoleCombat_Tarot_01")
  })

  it("has the question mark for what is not known yet", () => {
    expect(icons).toContain("UI_ItemIcon_None")
  })

  it("leaves out name cards, which only show for the account's own", () => {
    expect([...icons].some(icon => icon.startsWith("UI_NameCardPic_"))).toBe(false)
  })

  it("leaves out Miliastra Wonderland's items, which show only once wished for", () => {
    expect([...icons].some(icon => icon.startsWith("UI_Beyd_"))).toBe(false)
  })

  it("has only icon names", () => {
    for (const icon of icons) expect(icon).toMatch(/^UI_[A-Za-z0-9_]+$/)
  })
})
