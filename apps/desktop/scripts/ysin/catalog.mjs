// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

export function readTable(file) {
  return JSON.parse(readFileSync(file, "utf8"))
}

// Some rules refer to the talent table instead of embedding the actual
// multipliers. A combined sequence can use the mean per hit only when the
// rotation explicitly counts every hit in that sequence.
export function resolveTalentRatios(root, rules) {
  for (const [id, avatar] of Object.entries(rules.characters)) {
    for (const skill of avatar.Skills) {
      for (const row of skill.logic?.skills ?? []) {
        const parts = row.ratios?.[0]
        if (
          !Array.isArray(parts) ||
          !parts.length ||
          !parts.every(v => typeof v === "string" && /^\{param\d+\}(?:\+\{param\d+\})*$/.test(v))
        )
          continue
        const indices = parts.flatMap(part =>
          Array.from(part.matchAll(/\{param(\d+)\}/g), m => Number(m[1]) - 1),
        )
        const hits = parts.length === 1 ? 1 : indices.length
        const uses = Object.values(rules.rotations[id] ?? {})
          .map(r => r[row.name])
          .filter(n => n > 0)
        if (hits > 1 && (!uses.length || uses.some(n => n !== hits))) continue
        const file = join(root, "origin_data/Avatars", `${id}.json`)
        if (!existsSync(file)) continue
        const raw = readTable(file).Skills.find(item => item.Id === skill.Id)
        const levels = Object.values(raw?.Promote ?? {}).sort((a, b) => a.Level - b.Level)
        const ratios = levels.map(
          level => indices.reduce((sum, index) => sum + level.Param[index], 0) / hits,
        )
        if (
          ratios.length &&
          ratios.every(Number.isFinite) &&
          levels.every((level, i) => level.Level === i + 1)
        )
          row.ratios = ratios
      }
    }
  }
}

// Read only the generated literals. Importing the app's modules would also start its storage hooks.
function literal(source, name) {
  const marker = `const ${name} = `
  const start = source.indexOf(marker)
  if (start < 0) throw new Error(`Missing Ysin table ${name}`)
  return JSON.parse(source.slice(start + marker.length, source.indexOf(";\n", start)))
}

const stats = {
  "\u653b\u51fb\u529b%": "atk_",
  "\u751f\u547d\u503c%": "hp_",
  "\u9632\u5fa1\u529b%": "def_",
  "\u66b4\u51fb\u7387%": "critRate_",
  "\u66b4\u51fb\u4f24\u5bb3%": "critDMG_",
  "\u5143\u7d20\u7cbe\u901a": "eleMas",
  "\u5143\u7d20\u5145\u80fd\u6548\u7387%": "enerRech_",
  "\u6cbb\u7597\u52a0\u6210%": "heal_",
  "\u51b0\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "cryo_dmg_",
  "\u706b\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "pyro_dmg_",
  "\u98ce\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "anemo_dmg_",
  "\u96f7\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "electro_dmg_",
  "\u6c34\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "hydro_dmg_",
  "\u8349\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "dendro_dmg_",
  "\u5ca9\u5143\u7d20\u4f24\u5bb3\u52a0\u6210%": "geo_dmg_",
  "\u7269\u7406\u4f24\u5bb3\u52a0\u6210%": "physical_dmg_",
}
const weights = {
  CRITICAL: "critRate_",
  CRITICAL_HURT: "critDMG_",
  ELEMENT_MASTERY: "eleMas",
  HP_PERCENT: "hp_",
  DEFENSE_PERCENT: "def_",
  ATTACK_PERCENT: "atk_",
  CHARGE_EFFICIENCY: "enerRech_",
  HP: "hp",
  ATTACK: "atk",
  DEFENSE: "def",
}

function byName(table) {
  return new Map(Object.entries(table).map(([key, item]) => [item.name, key]))
}

function match(table, names) {
  return [...new Set(names.map(name => table.get(name)).filter(Boolean))]
}

export function buildCatalog(src, generated) {
  const read = file => readFileSync(join(src, "utils", file), "utf8").replaceAll("\r\n", "\n")
  const index = read("index.js")
  const avatars = literal(index, "avatarIndex")
  const builds = literal(read("defaultBuild.js"), "LOCAL_DEFAULT_BUILD")
  const points = literal(read("pointDict.js"), "LOCAL_POINT_DICT")
  const names = readTable(join(generated, "names.json"))
  const characters = byName(names.characters)
  const sets = byName(names.artifactSets)
  const weapons = byName(names.weapons)
  const profiles = {}
  for (const [id, spec] of Object.entries(builds)) {
    const avatar = avatars[id]
    if (!avatar || !points[id]) continue
    const key = id.startsWith("10000005-")
      ? `Traveler${avatar.element}`
      : characters.get(avatar.name)
    if (!key || !Object.hasOwn(names.characters, key) || profiles[key]) continue
    const substats = {}
    for (const [prop, score] of Object.entries(points[id])) {
      const good = weights[prop.replace(/^FIGHT_PROP_/, "")]
      if (good && score > 0) substats[good] = score
    }
    const goblet = spec["\u676f\u5b50\u4e3b\u8bcd\u6761"]
    profiles[key] = {
      id,
      sets: match(sets, spec["\u5723\u9057\u7269\u5957\u88c5"]),
      weapons: match(weapons, [
        spec["\u9996\u9009\u6b66\u5668"],
        ...spec["\u63a8\u8350\u6b66\u5668"],
      ]),
      teammates: match(characters, spec["\u63a8\u8350\u914d\u961f"]),
      mains: {
        sands: stats[spec["\u6c99\u6f0f\u4e3b\u8bcd\u6761"]] ?? "atk_",
        goblet: stats[goblet] ?? `${avatar.element.toLowerCase()}_dmg_`,
        circlet: stats[spec["\u5934\u4e3b\u8bcd\u6761"]] ?? "critRate_",
      },
      weights: substats,
    }
  }
  const weaponIds = {}
  for (const [id, item] of Object.entries(literal(index, "weaponIndex"))) {
    const key = weapons.get(item.name)
    if (key) weaponIds[key] = id
  }
  if (!Object.keys(profiles).length) throw new Error("No matching Ysin presets")
  return { catalog: { profiles, weaponIds }, avatars }
}
