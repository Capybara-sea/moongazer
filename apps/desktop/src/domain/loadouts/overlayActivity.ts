// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { PanelRead } from "@/lib/backend/enhancement"

// Salvage has its own hold for incomplete headings. Never carry the
// equipment table across a switch to salvage, inventory or another tab.
export function overlayActivity() {
  let lastArtifact: number | undefined
  let active = false
  return {
    standby: () => !active,
    observe(panel: PanelRead | null, salvage: boolean, failed: boolean, now: number) {
      if (salvage) lastArtifact = undefined
      else if (panel?.list || panel?.view === "artifact" || panel?.view === "enhancement")
        lastArtifact = now
      else if (
        !(failed || panel?.view === "unknown") ||
        lastArtifact === undefined ||
        now < lastArtifact ||
        now - lastArtifact > 1500
      )
        lastArtifact = undefined
      active = salvage || lastArtifact !== undefined
      return active
    },
    delay(confirming: boolean) {
      if (!active) return 2500
      return confirming ? 0 : 150
    },
  }
}
