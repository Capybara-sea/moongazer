// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type OverlayCard, setEnhancementOverlay } from "@/lib/backend/enhancement"

let loadoutCard: OverlayCard | null = null
let gameCard: OverlayCard | null = null
let pending = Promise.resolve()

function publish() {
  // The Drive Disc monitor publishes only while its game is in the foreground.
  const card = gameCard ?? loadoutCard
  const next = pending.then(() => setEnhancementOverlay(card))
  pending = next.catch(() => undefined)
  return next
}

export function publishLoadoutOverlay(card: OverlayCard | null) {
  loadoutCard = card
  return publish()
}

export function publishGameOverlay(card: OverlayCard | null) {
  gameCard = card
  return publish()
}
