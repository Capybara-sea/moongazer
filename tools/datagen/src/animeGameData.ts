// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Game } from "./agdItems.ts"
import { download } from "./download.ts"
import type { VisionNames } from "./snap.ts"
import { num, record } from "./tables.ts"

type Pin = { repo: string; commit: string }
/**
 * From the character's profile: the title under the name, what the Vision is called (a few
 * carry something else, such as a Gnosis) and the constellation's name. `vision` and
 * `constellation` are the names before a story reveals more; the `Revealed` ones, only where they
 * differ, the names after.
 */
export type Profile = {
  title: string
  vision: string
  visionRevealed?: string
  constellation: string
  constellationRevealed?: string
}
/** Game text by text hash. The dump leaves out empty texts, so a hash it lacks reads as empty. */
export type Text = (hash: unknown) => string

/** AnimeGameData's avatar ids of the twins. */
export const TWINS = [10000005, 10000007]
export const MANEKINS: Record<string, number> = { Manekin: 10000117, Manekina: 10000118 }
/**
 * FetterInfo's fields for what the Vision is called before and after a story reveals more. Their
 * names are obfuscated and change between game versions; when they are gone, the new ones are the
 * two fields that give Neuvillette (10000087) a name each.
 */
const LOCKED = "KDLGKIDOFBC"
const UNLOCKED = "OKGNAAAPNLP"

/** The maps are tens of MB, so a run reads each language once and passes the lookup around. */
export async function textMap({ repo, commit }: Pin, language: string): Promise<Text> {
  // The game splits its text between two maps; each hash is in one.
  const paths = [`TextMap/TextMap${language}.json`, `TextMap/TextMap_Medium${language}.json`]
  const maps = await Promise.all(
    paths.map(async path => record(JSON.parse(await download(repo, commit, path)), path)),
  )
  return hash => {
    if (typeof hash !== "number") throw new Error(`text hash ${hash} is not a number`)
    for (const map of maps) {
      const text = map[hash]
      // The game writes line breaks as a backslash and n.
      if (typeof text === "string") return text.replaceAll("\\n", "\n")
    }
    return ""
  }
}

/** Every character's profile by avatar id; `visions` are Vision names that win over the game's. */
export async function buildProfiles(g: Game, visions: Map<number, VisionNames>) {
  const [fetters, labels] = await Promise.all([
    g.table("FetterInfoExcelConfigData.json"),
    g.table("ManualTextMapConfigData.json"),
  ])
  const label = (id: string) => {
    const row = labels.find(row => row.textMapId === id)
    if (!row) throw new Error(`no UI text ${id}`)
    return g.text(row.textMapContentTextMapHash)
  }
  const vision = label("UI_STC_FETTER_VISION_BEFORE")
  const gnosis = label("UI_STC_FETTER_VISION_AFTER")
  const profiles = new Map<number, Profile>()
  for (const row of fetters) {
    if (!(LOCKED in row && UNLOCKED in row)) throw new Error("FetterInfo's Vision names moved")
    // The locked name is what the profile shows until a story reveals more, as the star wedge of
    // some Snezhnayans; the unlocked one, after. A character with only a locked name keeps it.
    // Without either name the game's label applies, the one for after a reveal when the
    // character has a Vision text for after one, as the Archons do.
    const fallback = g.chs(row.avatarVisionAfterTextMapHash) === "" ? vision : gnosis
    const name = (field: string) => (g.chs(row[field]) === "" ? "" : g.text(row[field]))
    const id = num(row, "avatarId")
    const { locked, unlocked } = visions.get(id) ?? {
      locked: name(LOCKED),
      unlocked: name(UNLOCKED),
    }
    const revealed = unlocked || locked || fallback
    const before = g.text(row.avatarConstellationBeforTextMapHash)
    const after = g.text(row.avatarConstellationAfterTextMapHash) || before
    profiles.set(id, {
      title: g.text(row.avatarTitleTextMapHash),
      vision: locked || revealed,
      ...(locked && revealed !== locked && { visionRevealed: revealed }),
      constellation: before || after,
      ...(before && after !== before && { constellationRevealed: after }),
    })
  }
  return profiles
}

/** The profile of a Traveler or a Manekin. Exports do not say which twin the Traveler is, so where
 * the twins' differ, as their constellations do in English, both are given. */
export function manualProfile(key: string, profiles: Map<number, Profile>): Profile {
  const manekin = MANEKINS[key]
  const ids = key.startsWith("Traveler") ? TWINS : manekin === undefined ? [] : [manekin]
  const found = ids.map(id => profiles.get(id))
  if (found.length === 0 || found.some(profile => !profile)) {
    throw new Error(`no profile for ${key}`)
  }
  const field = (name: keyof Profile) =>
    [...new Set(found.map(profile => profile?.[name]))].join(" / ")
  const visionRevealed = field("visionRevealed")
  const constellationRevealed = field("constellationRevealed")
  return {
    title: field("title"),
    vision: field("vision"),
    ...(visionRevealed && { visionRevealed }),
    constellation: field("constellation"),
    ...(constellationRevealed && { constellationRevealed }),
  }
}
