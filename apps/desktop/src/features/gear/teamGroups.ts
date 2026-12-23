// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  changeBy,
  type Group,
  groupOf,
  losesPieces,
  lowers,
  type MemberGear,
  type Team,
} from "@/domain/gearTeam"

/** The groups of the list, from the top. */
export const GROUPS = ["change", "choose", "stay"] as const satisfies readonly Group[]

export type Listed = {
  member: MemberGear
  /** How much more its pieces do, or its own sets where that is suggested, as changeBy has it. */
  by?: number
  /** Whether the number drops: as the player's build has it, or as its pieces go to others. */
  lower: boolean
  /** Whether that is for the pieces that go to others. */
  ceded: boolean
}

/**
 * The characters by what is to be done about them: those to change and those to choose about by
 * how much more they do, the ones that do less last; the rest in the order they pick.
 */
export function teamGroups({ members, givenTo }: Team): Record<Group, Listed[]> {
  const groups: Record<Group, Listed[]> = { change: [], choose: [], stay: [] }
  for (const member of members) {
    const loses = !member.kept && losesPieces(member, givenTo)
    const lower = lowers(member)
    const { now, next } = member.keeping ?? member
    groups[member.kept ? "stay" : groupOf(member, loses)].push({
      member,
      by: next && changeBy(now, next),
      lower,
      ceded: loses && lower,
    })
  }
  // What did nothing before is furthest ahead with anything; what nothing fits comes last.
  const rank = ({ member, by = Number.MAX_VALUE }: Listed) =>
    member.closest ? -Number.MAX_VALUE : by
  for (const id of ["change", "choose"] as const) groups[id].sort((a, b) => rank(b) - rank(a))
  return groups
}
