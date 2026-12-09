// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { str } from "./tables.ts"

/**
 * A Lunar Arcanum by its number in the export (1-22): its own name, the game's full name
 * ("Lunar Arcanum I: The Magician"), its compact face and its full art.
 */
type Arcanum = { id: number; name: string; full: string; icon: string; art: string }
export type Arcana = { arcana: Arcanum[] }

const CARDS = 22
/** Before the card's own name: "·" in Chinese, ": " in English. */
const SEPARATOR = /^.*(?:·|: )/

/** The Lunar Arcana: the export numbers them by their row in RoleCombatTarotCardExcelConfigData. */
export async function buildArcana(g: Game): Promise<Arcana> {
  const rows = await g.table("RoleCombatTarotCardExcelConfigData.json")
  if (rows.length !== CARDS) throw new Error(`${rows.length} Lunar Arcana, not ${CARDS}`)
  return {
    arcana: rows.map((row, i) => {
      const icon = str(row, "iconName").replace(/^Tarot\//, "")
      const full = g.text(row.cardNameTextMapHash)
      const name = full.replace(SEPARATOR, "")
      if (!/^UI_RoleCombat_Tarot_\d\d$/.test(icon)) throw new Error(`Lunar Arcanum icon ${icon}`)
      if (!name || name === full) throw new Error(`Lunar Arcanum ${i + 1}'s name "${full}"`)
      return { id: i + 1, name, full, icon, art: `${icon}_1` }
    }),
  }
}
