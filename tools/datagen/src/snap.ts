// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { download } from "./download.ts"
import { record } from "./tables.ts"

type Pin = { repo: string; commit: string }

const isName = (name: unknown): name is string => typeof name === "string" && name !== ""

/** What a Vision is called before a story reveals more and after; "" where there is no name. */
export type VisionNames = { locked: string; unlocked: string }

/**
 * What a character's Vision is called in `language`, by avatar id, where Snap.Metadata names it
 * in Chinese. AnimeGameData's text map lacks some of these, such as Aino's Moon Wheel, and its
 * dump cannot tell a missing text from an empty one, so these win.
 */
export async function visionNames(
  { repo, commit }: Pin,
  language: string,
): Promise<Map<number, VisionNames>> {
  const load = async (path: string, from = "CHS") =>
    record(JSON.parse(await download(repo, commit, `Genshin/${from}/${path}`)), path)
  const fields = async (id: string, from?: string) => {
    const fetter = record((await load(`Avatar/${id}.json`, from)).FetterInfo, "FetterInfo")
    return [fetter.VisionOverrideLocked, fetter.VisionOverrideUnlocked]
  }
  const ids = Object.keys(await load("Meta.json"))
    .filter(name => name.startsWith("Avatar/"))
    .map(name => name.slice("Avatar/".length))
  const names = await Promise.all(
    ids.map(async (id): Promise<[number, VisionNames][]> => {
      const named = (await fields(id)).map(isName)
      if (!named.includes(true)) return []
      const [locked, unlocked] = (await fields(id, language)).map((vision, at) => {
        if (!named[at]) return ""
        if (!isName(vision)) throw new Error(`no ${language} Vision name for avatar ${id}`)
        return vision
      })
      return [[Number(id), { locked: locked ?? "", unlocked: unlocked ?? "" }]]
    }),
  )
  return new Map(names.flat())
}
