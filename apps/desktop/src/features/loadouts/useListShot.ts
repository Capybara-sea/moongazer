// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect } from "react"
import type { ListShot } from "@/domain/loadouts/scanReport"
import { text } from "@/i18n"
import { onArtifactPngRequest, saveArtifactPng } from "@/lib/backend/enhancement"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { analysisPng } from "./scanImage"

const state = useLoadoutStore.getState
const t = text.loadouts
const s = t.scanData

export function requestPng() {
  const { overlay, tileCheck, shotRequest, filter } = state()
  if (!overlay || tileCheck || shotRequest) return
  filter({
    shotRequest: { expires: Date.now() + 6000, save: true },
    shotError: undefined,
    shotNotice: undefined,
  })
}

export function useListShot() {
  const request = useLoadoutStore(store => store.shotRequest)
  const notice = useLoadoutStore(store => store.shotNotice)
  useEffect(() => {
    const listening = onArtifactPngRequest(requestPng).catch(() => {
      state().filter({ shotError: s.saveFailed })
    })
    return () => {
      void listening.then(stop => stop?.())
    }
  }, [])
  useEffect(() => {
    if (!request) return
    const timer = window.setTimeout(
      () => {
        if (state().shotRequest !== request) return
        state().filter({
          shotRequest: undefined,
          shotError: request.save ? s.noList : t.shotTimeout,
          shotNotice: request.save ? s.noList : undefined,
        })
      },
      Math.max(0, request.expires - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [request])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => state().filter({ shotNotice: undefined }), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])
  return request?.save ? s.saving : notice
}

type ShotRequest = NonNullable<ReturnType<typeof state>["shotRequest"]>

// Only the request that started the read can consume this frame. Releasing
// it before encoding also keeps a second scan from saving the same click.
export async function finishShot(request: ShotRequest, shot: ListShot) {
  const { filter, overlay, shotRequest, tileCheck } = state()
  if (!overlay || tileCheck || request !== shotRequest || Date.now() >= request.expires) return
  filter({
    shotRequest: undefined,
    shot,
    shotError: undefined,
    shotNotice: request.save ? s.saving : undefined,
  })
  if (!request.save) return
  try {
    const path = await saveArtifactPng(analysisPng(shot))
    if (state().shot === shot && !state().shotRequest)
      filter({ shot: { ...shot, path }, shotNotice: s.saved })
  } catch {
    if (state().shot === shot && !state().shotRequest)
      filter({ shotError: s.saveFailed, shotNotice: s.saveFailed })
  }
}
