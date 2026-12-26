// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import type { EnhancementInput, Upgrade } from "@/domain/loadouts/enhancement"
import { screenTarget, visuallyUnique } from "@/domain/loadouts/screen"
import type { Guidance } from "@/domain/loadouts/tiles"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { cancelArtifactInspection } from "@/lib/backend/artifactScreen"
import {
  type Combination,
  checkArtifactTiles,
  type PanelRead,
  type Vocabulary,
} from "@/lib/backend/enhancement"
import { useLoadoutStore } from "@/stores/loadoutStore"

const state = useLoadoutStore.getState
const t = text.loadouts

export function stopCheck(message?: string) {
  state().filter({ tileCheck: undefined, tileResult: message })
}

export function useTileCheck(data: EnhancementInput, loginAt: number | null, pinned: string) {
  const expires = useLoadoutStore(s => s.tileCheck?.expires)
  const result = useLoadoutStore(s => s.tileResult)
  useEffect(() => {
    if (!expires) return
    const timer = window.setTimeout(
      () => stopCheck(t.tileTimeout),
      Math.max(0, expires - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [expires])
  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(() => state().filter({ tileResult: undefined }), 6500)
    return () => window.clearTimeout(timer)
  }, [result])
  useEffect(() => {
    // A request belongs to the live inventory and scope it was made for.
    const valid =
      loginAt !== null && data.artifacts.length && (!pinned || data.characters.includes(pinned))
    if (!valid && state().tileCheck) stopCheck(t.tileStopped)
    return () => {
      if (state().tileCheck || state().tileResult) stopCheck()
    }
  }, [data, loginAt, pinned])
}

export function checkScope(inGame: boolean, character: string | undefined) {
  const { tileCheck: request, filter } = state()
  if (!request || request.running) return
  if (
    (!inGame && request.inGame) ||
    (request.character && character && character !== request.character)
  ) {
    stopCheck(t.tileStopped)
  } else if (inGame && (!request.inGame || (!request.character && character))) {
    filter({ tileCheck: { ...request, inGame: true, character } })
  }
}

type Check = {
  inventory: EnhancementInput["artifacts"]
  best: Upgrade
  guidance: Guidance
  candidates: Combination[]
  words: Vocabulary
  loginAt: number
}

// Only the explicit button arms a single pass. Tile centers are determined
// again by the native scanner and never accepted from this window.
export async function tryTileCheck({
  inventory,
  best,
  guidance,
  candidates,
  words,
  loginAt,
}: Check): Promise<PanelRead[] | undefined> {
  const { tileCheck: request, filter } = state()
  if (!request || request.running || request.character !== best.character) return
  if (Date.now() >= request.expires) {
    stopCheck(t.tileTimeout)
    return
  }
  const piece = inventory[best.index]
  if (!piece || !guidance.stable || !candidates.length) return
  if (!visuallyUnique(piece, inventory)) {
    stopCheck(t.tileIdentical)
    return
  }
  if (guidance.confirmed) {
    stopCheck(t.tileFound(1))
    return
  }
  const running = { ...request, running: true }
  filter({ tileCheck: running })
  // An account switch may reset the store before React unmounts the monitor.
  // Abort the native pass as soon as this particular request is withdrawn.
  const unsubscribe = useLoadoutStore.subscribe(s => {
    if (s.tileCheck === running) return
    unsubscribe()
    void cancelArtifactInspection().catch(() => filter({ overlayError: t.capture }))
  })
  try {
    const result = await checkArtifactTiles({
      words,
      candidates,
      loginAt,
      expires: running.expires,
      target: screenTarget(piece, best.character),
    })
    unsubscribe()
    if (state().tileCheck !== running) return
    filter({
      tileCheck: undefined,
      tileResult: result.found
        ? t.tileFound(result.panels.length)
        : t.tileNotFound(result.panels.length),
    })
    return result.panels
  } catch (error) {
    unsubscribe()
    if (state().tileCheck === running) {
      const { kind } = toBackendError(error)
      const message =
        kind === "blocked"
          ? t.tileBlocked
          : kind === "ocr" || kind === "busy"
            ? t[kind]
            : t.tileStopped
      filter({ tileCheck: undefined, tileResult: message })
    }
    return
  }
}
