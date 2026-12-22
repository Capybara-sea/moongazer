// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { elementOf, formatStat } from "@/domain/builds"
import {
  ANY,
  BY_WEIGHTS,
  CURRENT,
  type GearBuild,
  type Limit,
  type LimitStat,
  presetRole,
} from "@/domain/gear"
import { entryTitle, lookup, statName, statShort } from "@/domain/names"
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
  return setsName(sets)
}

/** What a build's sets are called together. */
export function setsName([first, second]: readonly string[]) {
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

/** The key a stat with a range is named by; DMG of the character's element by that element's. */
function statKey(stat: LimitStat, characterKey: string) {
  if (stat !== "elemental") return stat
  const element = elementOf(characterKey)
  return element && `${element}_dmg_`
}

/** Whether a stat with a range is a percentage. */
export const isPercent = (stat: LimitStat) => stat.endsWith("_") || stat === "elemental"

/** What a stat with a range is called; none for DMG of the element of a character without one. */
export function limitName(stat: LimitStat, characterKey: string) {
  const key = statKey(stat, characterKey)
  return key && statName(key)
}
export const limitShort = (stat: LimitStat, characterKey: string) =>
  statShort(statKey(stat, characterKey) ?? stat, true)

/** A stat's amount: a whole limit without decimals, what a panel comes to with one. */
export function amountText(stat: LimitStat, value: number) {
  if (Number.isInteger(value) && isPercent(stat)) return `${value}%`
  return formatStat(isPercent(stat) ? "x_" : "x", value)
}

/** A range as a build's card has it: "ER \u2265 180%", "EM 200\u2013800". */
export function limitText(stat: LimitStat, { min, max }: Limit, characterKey: string) {
  const name = limitShort(stat, characterKey)
  if (min && max) return `${name} ${amountText(stat, min)}\u2013${amountText(stat, max)}`
  if (min) return `${name} \u2265 ${amountText(stat, min)}`
  return max ? `${name} \u2264 ${amountText(stat, max)}` : undefined
}
