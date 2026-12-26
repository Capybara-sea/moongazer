// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { download } from "./download.ts"
import { scannerDiscNames } from "./manual.ts"

type Pin = { repo: string; commit: string }
type Strings = Record<string, string>
type Localized = Record<"zh-cn" | "en", Strings>
type Item = { id: string; name: string; rarity?: number; icon?: string }
type Catalog = Record<string, Item>

/** UIGF uses numeric game IDs. ZOOD uses Zenless Optimizer keys for the same items. */
export async function gameCatalogs(enka: Pin, optimizer: Pin) {
  async function table<T>(path: string): Promise<T> {
    return JSON.parse(await download(enka.repo, enka.commit, `store/${path}.json`))
  }
  async function ids(kind: string): Promise<Strings> {
    const path = `libs/zzz/dm/src/dm/${kind}/${kind}IdMap.json`
    return JSON.parse(await download(optimizer.repo, optimizer.commit, path))
  }
  const [
    hsrText,
    characters,
    cones,
    relics,
    zzzText,
    agents,
    engines,
    discs,
    agentIds,
    engineIds,
    discIds,
  ] = await Promise.all([
    table<Localized>("hsr/hsr"),
    table<Record<string, { AvatarName: { Hash: string }; Rarity: number }>>("hsr/avatars"),
    table<Record<string, { EquipmentName: { Hash: string }; Rarity: number }>>("hsr/weapons"),
    table<{ Sets: Record<string, { Name: string }> }>("hsr/relics"),
    table<Localized>("zzz/locs"),
    table<Record<string, { Name: string; Rarity: number; CircleIcon: string }>>("zzz/avatars"),
    table<Record<string, { ItemName: string; Rarity: number; ImagePath: string }>>("zzz/weapons"),
    table<{ Suits: Record<string, { Name: string; Icon: string }> }>("zzz/equipments"),
    ids("character"),
    ids("wengine"),
    ids("disc"),
  ])

  function localized(lang: keyof Localized) {
    function entries<T extends { Rarity?: number; Name?: string }>(
      rows: Record<string, T>,
      texts: Strings,
      field: (row: T) => string,
      aliases?: Strings,
      image?: (row: T) => string,
    ) {
      const result: Catalog = {}
      for (const [id, row] of Object.entries(rows)) {
        const name = texts[field(row)]?.trim()
        if (!name || /^\d+$/.test(name)) continue
        // Nanoka serves the same Zenless icon names as WebP, without the directory.
        const icon = image?.(row)
          ?.split("/")
          .at(-1)
          ?.replace(/\.png$/, "")
        const entry = { id, name, rarity: row.Rarity, icon }
        result[id] = entry
        const alias = aliases?.[id]
        if (alias) result[alias] = entry
      }
      if (!Object.keys(result).length) throw new Error("Empty game name table")
      return result
    }
    const sets = entries(
      discs.Suits,
      zzzText[lang],
      r => r.Name,
      discIds,
      r => r.Icon,
    )
    // Drive Disc scanner exports identify sets by their Simplified Chinese names.
    for (const [id, row] of Object.entries(discs.Suits)) {
      const name = zzzText["zh-cn"][row.Name]?.trim()
      const set = sets[id]
      if (!set) continue
      if (name) sets[name] = set
      const alias = scannerDiscNames[id]
      if (alias) sets[alias] = set
    }
    return {
      hsr: {
        characters: entries(characters, hsrText[lang], r => r.AvatarName.Hash),
        weapons: entries(cones, hsrText[lang], r => r.EquipmentName.Hash),
        sets: entries(relics.Sets, hsrText[lang], r => r.Name),
      },
      zzz: {
        characters: entries(
          agents,
          zzzText[lang],
          r => r.Name,
          agentIds,
          r => r.CircleIcon,
        ),
        weapons: entries(
          engines,
          zzzText[lang],
          r => r.ItemName,
          engineIds,
          r => r.ImagePath,
        ),
        sets,
      },
    }
  }
  return { zh: localized("zh-cn"), en: localized("en") }
}
