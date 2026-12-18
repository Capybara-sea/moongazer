// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import type { SlotKey } from "@/domain/good"

export type ArtifactSort = "level" | "substats"

/** How the artifact cards are filtered and sorted. */
type ArtifactListState = {
  /** null shows every slot. */
  slot: SlotKey | null
  /** A set key; null shows every set. */
  set: string | null
  /** At most one of the two equipped filters is on. */
  onlyEquipped: boolean
  onlyFree: boolean
  sort: ArtifactSort
  setSlot: (slot: SlotKey | null) => void
  setSet: (set: string | null) => void
  setOnlyEquipped: (onlyEquipped: boolean) => void
  setOnlyFree: (onlyFree: boolean) => void
  setSort: (sort: ArtifactSort) => void
  /** Puts the filters back; the sort stays. */
  reset: () => void
}

export const useArtifactListStore = create<ArtifactListState>(update => ({
  slot: null,
  set: null,
  onlyEquipped: false,
  onlyFree: false,
  sort: "level",
  setSlot: slot => update({ slot }),
  setSet: set => update({ set }),
  setOnlyEquipped: onlyEquipped =>
    update(onlyEquipped ? { onlyEquipped, onlyFree: false } : { onlyEquipped }),
  setOnlyFree: onlyFree => update(onlyFree ? { onlyFree, onlyEquipped: false } : { onlyFree }),
  setSort: sort => update({ sort }),
  reset: () => update({ slot: null, set: null, onlyEquipped: false, onlyFree: false }),
}))
