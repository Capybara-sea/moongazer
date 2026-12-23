// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import { travelerGains } from "@/domain/travelerGains"
import { useGearSeedStore } from "@/stores/gearSeedStore"
import type { GearProps } from "./useSolo"

/** Has the pieces worth levelling worked out for these characters, `first` before the others. */
export function useSeeds(
  { account, gear, owner }: GearProps,
  characterKeys: readonly string[],
  first?: string,
) {
  useEffect(() => {
    const source = { ...account, travelerGains: travelerGains(account) }
    useGearSeedStore.getState().work(owner, source, gear, characterKeys, first)
  }, [account, gear, owner, characterKeys, first])
}
