// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ARCANA_BACK, ARCANA_BACKGROUND } from "@/domain/arcana"
import { ELEMENT_ICONS, WEAPON_TYPE_ICONS } from "@/domain/elements"
import { collection, names } from "@/domain/gameData"
import { SLOT_ICONS } from "@/domain/good"

const ICON = /^UI_[A-Za-z0-9_]+$/
const RELIC = /^UI_RelicIcon_(\d+)_\d$/

/**
 * Every icon a page may show for any account, to download ahead of time: the
 * game data's icons, each artifact set's five pieces, the elements, the
 * weapon type and artifact piece glyphs and the Lunar Arcana's back and
 * background. Name cards and profile frames are left out, since only the
 * account's own show.
 */
export function allIcons(): string[] {
  const found = new Set<string>([
    ...Object.values(ELEMENT_ICONS),
    ...Object.values(WEAPON_TYPE_ICONS),
    ...Object.values(SLOT_ICONS),
    ARCANA_BACK,
    ARCANA_BACKGROUND,
  ])
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      const relic = value.match(RELIC)?.[1]
      if (relic !== undefined) {
        for (const slot of [1, 2, 3, 4, 5]) found.add(`UI_RelicIcon_${relic}_${slot}`)
      } else if (ICON.test(value)) {
        found.add(value)
      }
    } else if (typeof value === "object" && value !== null) {
      for (const item of Object.values(value)) visit(item)
    }
  }
  visit(names)
  visit(collection)
  return [...found]
}
