// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { names } from "@/domain/gameData"
import { characterCaps, isPlannable, talentPhase, weaponCaps } from "@/domain/planner"
import { ITEM_IDS, itemOf } from "@/domain/wishes"
import type { HutaoPlannerCatalog } from "@/lib/backend/hutao"

function plannerMetadata(): HutaoPlannerCatalog {
  const weapons: Record<string, { rarity: number }> = names.weapons
  const items: Record<
    number,
    { key: string; kind: "character" | "weapon"; caps: readonly number[] }
  > = {}
  for (const id of ITEM_IDS) {
    const item = itemOf(id)
    if (!item) continue
    const kind = item.kind === "characters" ? "character" : "weapon"
    if (!isPlannable(kind, item.key)) continue
    items[id] = {
      key: item.key,
      kind,
      caps: kind === "character" ? characterCaps() : weaponCaps(weapons[item.key]?.rarity ?? 5),
    }
  }
  return { items, talentPhases: Array.from({ length: 10 }, (_, i) => talentPhase(i + 1)) }
}

let plannerCatalog: HutaoPlannerCatalog | undefined
/** The catalog for Snap Hutao's projects, built once. */
export const hutaoPlannerCatalog = () => (plannerCatalog ??= plannerMetadata())
