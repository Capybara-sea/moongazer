// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ANY, BY_WEIGHTS, CURRENT, type GearBuild, presetRole } from "@/domain/gear"
import { entryTitle, lookup } from "@/domain/names"
import { text } from "@/i18n"

const t = text.gear

export const setName = (key: string) => lookup("artifactSets", key).name

const roles: Record<string, string> = t.roles

/** A build's name: the player's, else what a default one is for, else its sets. */
export function buildName(build: GearBuild) {
  const { name, sets } = build
  if (name) return name
  const role = roles[presetRole(build) ?? ""]
  if (role) return role
  const [first, second] = sets
  if (!first) return t.by.any
  return second && second !== first
    ? t.twoTwo(setName(first), setName(second))
    : t.four(setName(first))
}

/** What pieces were picked by, as a name: a build of `builds` by its id, or one of the fixed ways. */
export function byName(by: string, builds: readonly GearBuild[]) {
  if (by === CURRENT) return t.by.current
  if (by === ANY) return t.by.any
  const build = builds.find(each => each.id === by)
  return build ? buildName(build) : t.by.any
}

/** What a build is worked out by: one of miao-plugin's entries by its title, or BY_WEIGHTS. */
export const entryName = (entry: string) => (entry === BY_WEIGHTS ? t.byWeights : entryTitle(entry))
