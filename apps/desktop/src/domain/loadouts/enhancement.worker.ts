// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { EnhancementInput } from "./enhancement"

// Game data loads with top-level await. Install the listener first so the
// worker cannot drop its only request while those modules are still loading.
self.onmessage = async (event: MessageEvent<EnhancementInput>) => {
  try {
    const { upgrades } = await import("./enhancement")
    self.postMessage(upgrades(event.data))
  } catch {
    self.postMessage(null)
  }
}
