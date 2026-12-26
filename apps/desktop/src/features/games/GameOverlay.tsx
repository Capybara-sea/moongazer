// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { PanelsTopLeft } from "lucide-react"
import { useEffect, useRef } from "react"
import { Notice } from "@/components/Notice"
import { catalogDisc, discReader, discScanner } from "@/domain/discRecognition"
import { gameItem, scanNames } from "@/domain/gameCatalog"
import { text } from "@/i18n"
import type { DiscPanel } from "@/lib/backend/discPanel"
import { BackendError } from "@/lib/backend/shared"
import { iconUrl } from "@/lib/iconUrl"
import { publishGameOverlay } from "@/lib/overlayController"
import { useGameOverlayStore } from "@/stores/gameOverlayStore"
import { useGameStore } from "@/stores/gameStore"
import { discCard, discSummary } from "./discCard"
import { useDiscAnalysis } from "./useDiscAnalysis"

const t = text.games
const overlay = useGameOverlayStore.getState

export function GameOverlayToggle() {
  const enabled = useGameOverlayStore(s => s.enabled)
  return (
    <Button
      variant={enabled ? "outline" : "secondary"}
      aria-pressed={enabled}
      onPress={() => overlay().toggle()}
    >
      <PanelsTopLeft aria-hidden size={16} />
      {enabled ? t.overlayOff : t.overlayOn}
    </Button>
  )
}

export function GameOverlayStatus() {
  const enabled = useGameOverlayStore(s => s.enabled)
  const error = useGameOverlayStore(s => s.error)
  if (error) return <Notice tone="warn" title={error} />
  return enabled && <Notice title={t.overlayNote} detail={t.overlayHelp} />
}

// The WebView already decodes Nanoka artwork for inventory cards. Only send
// the small RGB references to Windows. Game pixels never enter the WebView.
async function reference(id: string) {
  const icon = gameItem("zzz", "sets", id).icon
  if (!icon) return []
  const image = new Image()
  image.crossOrigin = "anonymous"
  image.src = iconUrl(icon)
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 12
  const ctx = canvas.getContext("2d")
  if (!ctx) return []
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(image, 0, 0, 12, 12)
  return Array.from(ctx.getImageData(0, 0, 12, 12).data).filter((_, i) => i % 4 !== 3)
}

export function GameOverlay() {
  const enabled = useGameOverlayStore(s => s.enabled)
  const profile = useGameStore(
    s => s.zzz.profiles.find(row => row.uid === s.zzz.uid) ?? s.zzz.profiles[0],
  )
  const pending = useRef(Promise.resolve())
  const recommendations = useDiscAnalysis(enabled ? profile?.inventory : undefined)
  const analysis = useRef(recommendations)
  useEffect(() => {
    analysis.current = recommendations
  }, [recommendations])
  useEffect(() => {
    if (!enabled || !profile) return
    let stopped = false
    let timer: number
    let delay = 0
    let displayed = false
    const gear = profile.inventory.gear.map(catalogDisc)
    const reader = discReader(gear)
    const references: number[][] = []
    const readPanel = discScanner(references)
    let iconWarning: string | undefined
    void Promise.all(scanNames("zzz", "sets").map(([id]) => reference(id).catch(() => []))).then(
      icons => {
        if (stopped) return
        references.push(...icons)
        if (icons.some(icon => !icon.length)) iconWarning = t.overlayIcons
      },
    )
    function queue() {
      pending.current = pending.current.then(scan, scan)
    }
    async function scan() {
      if (stopped) return
      let panel: DiscPanel | null = null
      let error: string | undefined
      try {
        panel = await readPanel(delay)
      } catch (e) {
        if (!(e instanceof BackendError && e.kind === "changed"))
          error =
            e instanceof BackendError && e.kind === "ocr" ? t.overlayOcr : t.overlayUnavailable
      }
      if (stopped || !overlay().enabled) return
      const focus = reader.observe(panel)
      const card = focus
        ? discCard(gear, focus, analysis.current)
        : panel
          ? discSummary(gear, analysis.current)
          : null
      try {
        if (card || displayed) await publishGameOverlay(card)
        displayed = !!card
      } catch {
        if (!stopped) {
          overlay().clear()
          overlay().report(t.overlayUnavailable)
        }
        return
      }
      if (stopped) return
      if (error || panel) overlay().report(error ?? iconWarning)
      if (error) {
        timer = window.setTimeout(queue, 2400)
        return
      }
      delay =
        !panel || panel.view === "unknown"
          ? 300
          : panel.view === "disc" && focus?.status === "waiting"
            ? 0
            : 90
      queue()
    }
    queue()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      void publishGameOverlay(null).catch(() => overlay().report(t.overlayUnavailable))
    }
  }, [enabled, profile])
  return null
}
