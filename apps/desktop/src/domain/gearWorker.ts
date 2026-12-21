// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The gear worker: works out the gear page's suggestions off the page's thread. */

import type { GearData } from "./gear"
import { type PackedTeam, packTeam, type Source, type TeamOptions } from "./gearTeam"
import { type BuildGoals, buildGoals, teamGear } from "./gearTeamSearch"

export type GearJobs = {
  team: { ask: { account: Source; gear: GearData; options: TeamOptions }; answer: PackedTeam }
  goals: {
    ask: { account: Source; gear: GearData; character: string; options: TeamOptions }
    answer: BuildGoals
  }
}
export type GearAsk = { [K in keyof GearJobs]: { job: K } & GearJobs[K]["ask"] }[keyof GearJobs]
export type GearAnswer = { answer: PackedTeam | BuildGoals } | { error: string }

self.onmessage = ({ data }: MessageEvent<GearAsk>) => {
  const reply = (message: GearAnswer) => self.postMessage(message)
  try {
    const { account, gear, options } = data
    reply({
      answer:
        data.job === "team"
          ? packTeam(teamGear(account, gear, options), account.artifacts)
          : buildGoals(account, gear, data.character, options),
    })
  } catch (error) {
    reply({ error: error instanceof Error ? error.message : String(error) })
  }
}
