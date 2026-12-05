// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { characters, game, manualCharacters, sets, weapons } from "./agdItems.ts"
import { textMap } from "./animeGameData.ts"
import { headlessAliases, travelerNames } from "./manual.ts"
import { buildTables } from "./tables.ts"

const [out, ...extra] = process.argv.slice(2)
if (!out || extra.length) throw new Error("usage: node headlessCatalog.ts <output.json>")
const { animeGameData: pin } = JSON.parse(
  await readFile(join(import.meta.dirname, "..", "sources.json"), "utf8"),
) as { animeGameData: { repo: string; commit: string } }
const [chs, en] = await Promise.all([textMap(pin, "CHS"), textMap(pin, "EN")])
const g = game(pin, chs, en)
const [avatars, arms, artifactSets, manual] = await Promise.all([
  characters(g, new Map()),
  weapons(g),
  sets(g),
  manualCharacters(g, undefined, travelerNames),
])
const { tables } = buildTables({ characters: avatars, weapons: arms, artifactSets, materials: [] })
const project = <T, U>(table: Record<string, T>, select: (row: T) => U) =>
  Object.fromEntries(Object.entries(table).map(([key, row]) => [key, select(row)]))

const catalog = {
  characters: project({ ...tables.characters, ...manual }, ({ name, element, weapon }) => ({
    name,
    element,
    weapon,
  })),
  weapons: project(tables.weapons, ({ name, type, rarity }) => ({ name, type, rarity })),
  sets: project(tables.artifactSets, ({ name }) => ({ name })),
  aliases: headlessAliases,
}
await writeFile(out, `${JSON.stringify(catalog)}\n`)
