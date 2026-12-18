// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { ANY, CURRENT, type GearBuild } from "@/domain/gear"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"

const t = text.gear

export const setName = (key: string) => lookup("artifactSets", key).name

/** A build's name: the player's, else its sets. */
export function buildName({ name, sets }: GearBuild) {
  if (name) return name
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
