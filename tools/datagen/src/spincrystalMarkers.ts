// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { readFile } from "node:fs/promises"
import type { Furnishings } from "./furnishing.ts"
import { spincrystalText } from "./manual.ts"
import { list, num, str } from "./tables.ts"

type Crystal = Pick<Furnishings["spincrystals"][number], "id" | "key" | "label" | "hint">
type Locations = Record<string, number[]>

export function matchMarkers(crystals: Crystal[], input: unknown): Locations {
  // Named editions can have a "part one" too. Only numbered non-shop items have map locations.
  const expected = crystals.filter(
    c => /^RadiantSpincrystal[0-9]+$/.test(c.key) && c.hint !== spincrystalText.shop,
  )
  const byLabel = new Map(expected.map(c => [c.label, c.id]))
  if (!expected.length || byLabel.size !== expected.length) throw new Error("Invalid item names")

  const seen = new Set<number>()
  const groups = new Map<number, { id: number; count: number; references: unknown[] }[]>()
  for (const marker of list(input, "spincrystal markers")) {
    const material = byLabel.get(str(marker, "label"))
    const id = num(marker, "id")
    const count = num(marker, "count")
    const references = marker.references
    if (!material || !Number.isInteger(id) || id <= 0 || id > 0xffff_ffff || seen.has(id)) {
      throw new Error("Unknown or repeated spincrystal marker")
    }
    if ((count !== 0 && count !== 1) || !Array.isArray(references)) {
      throw new Error("Invalid spincrystal marker")
    }
    seen.add(id)
    const group = groups.get(material) ?? []
    group.push({ id, count, references })
    groups.set(material, group)
  }
  if (groups.size !== expected.length) throw new Error("Incomplete spincrystal coverage")
  const result: Locations = {}
  for (const [material, group] of groups) {
    // After a world change the two locations of one item refer to each other. The old
    // location still works but counts as zero towards the map's total.
    const primary = group.filter(m => m.count === 1)
    const [main] = primary
    if (!main || primary.length !== 1) throw new Error("Conflicting spincrystal markers")
    if (main.references.some(ref => !group.some(m => m.id === ref))) {
      throw new Error("Missing alternate location")
    }
    for (const other of group) {
      if (other === main) continue
      if (!main.references.includes(other.id) || !other.references.includes(main.id)) {
        throw new Error("Unconfirmed alternate location")
      }
    }
    result[material] = group.map(m => m.id).sort((a, b) => a - b)
  }
  return result
}

export async function spincrystalMarkers(crystals: Crystal[], file?: string): Promise<Locations> {
  if (!file) return {}
  try {
    return matchMarkers(crystals, JSON.parse(await readFile(file, "utf8")))
  } catch {
    console.warn("::warning::Invalid spincrystal map data. Map buttons will be hidden.")
    return {}
  }
}
