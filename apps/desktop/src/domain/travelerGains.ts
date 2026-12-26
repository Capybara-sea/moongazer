// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Account } from "./account"
import type { BaseStatKey, Gains } from "./stats"

/**
 * What quests leave the Traveler with for good, whatever the element. Written by hand, after the
 * BWIKI Traveler page: no table links these stats to their quests. The passives Song of the Welkin
 * Moon: Act VIII unlocks are not here: they work in battle and are not on the game's panel.
 */
const QUEST_GAINS: readonly {
  quest: number
  base: Partial<Record<BaseStatKey, number>>
  eleMas?: number
}[] = [
  // "Ever So Close", Chapter III: Act I: the knowledge capsule.
  { quest: 3006, base: { atk: 3 } },
  // "Special Training", Skirk's story quest: its three sessions.
  { quest: 15035, base: { atk: 7, hp: 50 }, eleMas: 15 },
]

export const GAIN_QUESTS = QUEST_GAINS.map(gain => gain.quest)

/** The stats the account's finished quests gave its Traveler; none when the quests were not read. */
export function travelerGains({ collections }: Pick<Account, "collections">): Gains {
  const done = QUEST_GAINS.filter(({ quest }) => collections?.quests?.has(quest))
  const base = (key: BaseStatKey) => done.reduce((sum, gain) => sum + (gain.base[key] ?? 0), 0)
  return {
    base: { hp: base("hp"), atk: base("atk") },
    stats: { eleMas: done.reduce((sum, gain) => sum + (gain.eleMas ?? 0), 0) },
  }
}
