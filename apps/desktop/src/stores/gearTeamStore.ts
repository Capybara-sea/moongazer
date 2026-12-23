// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { currentPresets, type GearData } from "@/domain/gear"
import { askTeam } from "@/domain/gearAsk"
import type { Source, Team, TeamOptions } from "@/domain/gearTeam"
import { unpackTeam } from "@/domain/gearTeam"

type GearTeamState = {
  /** The last team worked out; none before the first. It stays while the next is worked out. */
  team: Team | null
  /** Whether `team` is being replaced, or the first is worked out. */
  working: boolean
  /** Why the last one failed; the team before it stays. */
  error: string | null
  /**
   * Works the team out, unless it already is or is under way for the same. `owner` says whose the
   * account is: another's team is not left standing meanwhile.
   */
  work: (owner: string, account: Source, gear: GearData, options: TeamOptions) => void
  /** Drops what is under way. */
  stop: () => void
}

/** What the team shown, and the one under way, are for. */
let shownFor: string | null = null
let shownOwner: string | null = null
let under: { key: string; stop: () => void } | null = null

/** Every character's suggested pieces, worked out in the gear worker, the latest asked for only. */
export const useGearTeamStore = create<GearTeamState>((set, get) => ({
  team: null,
  working: false,
  error: null,
  work(owner, { characters, weapons, artifacts, travelerGains }, gear, options) {
    const account = { characters, weapons, artifacts, travelerGains }
    // By content: auto sync saves snapshots with the same characters, weapons and artifacts. What a
    // build is called changes nothing.
    const { version } = currentPresets()
    const key = JSON.stringify([account, gear, options, version], (name, value) =>
      name === "name" ? undefined : value,
    )
    if (under?.key === key) return
    get().stop()
    if (key === shownFor) return
    if (owner !== shownOwner) set({ team: null })
    shownFor = null
    shownOwner = owner
    const { answer, stop } = askTeam({ account, gear, options })
    const job = { key, stop }
    under = job
    set({ working: true, error: null })
    answer.then(
      packed => {
        if (under !== job) return
        under = null
        shownFor = key
        set({ team: unpackTeam(packed, artifacts), working: false })
      },
      (error: Error) => {
        if (under !== job) return
        under = null
        set({ working: false, error: error.message })
      },
    )
  },
  stop() {
    under?.stop()
    under = null
    if (get().working || get().error !== null) set({ working: false, error: null })
  },
}))
