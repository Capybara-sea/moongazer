// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  type CandidateCounts,
  type ListShot,
  previewRect,
  type ScanReport,
} from "@/domain/loadouts/scanReport"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { formatTimeWithSeconds } from "@/lib/format"

const t = text.loadouts
const s = t.scanData

export function totals(c: CandidateCounts) {
  return s.counts(c.total, c.total - c.offSet, c.offSet, c.alternate, c.improving)
}

export function summary(report: ScanReport) {
  const yes = (value: boolean) => (value ? s.yes : s.no)
  const view = report.list ? s.list : s.views[report.view]
  const label = report.character ? lookup("characters", report.character).name : "—"
  return [
    [
      s.time,
      formatTimeWithSeconds(report.at),
      report.live ? t.overlayLive : t.overlaySnapshot,
    ].join(" · "),
    [
      view,
      report.size.join(" × "),
      label,
      s.sources[report.source],
      report.slot && text.game.slots[report.slot],
    ]
      .filter(Boolean)
      .join(" · "),
    report.mismatch && t.tileWrongCharacter,
    report.targetSets?.length &&
      [
        report.targetSets.length === 1 ? t.four : text.artifacts.set,
        ...report.targetSets.map(key => lookup("artifactSets", key).name),
      ].join(" · "),
    report.candidates && totals(report.candidates),
    s.detail(yes(report.readSet), yes(report.readMain), report.statCount),
    s.grid(report.tiles, report.selection ?? "—", report.checked, report.position ?? "—"),
    report.ambiguous && t.tileIdentical,
    report.previewScore && t.tilePreview,
    s.outlines(report.outlines, yes(report.selectionRead), yes(report.confirmed)),
  ]
    .filter(Boolean)
    .join("\n")
}

export function drawShot(node: HTMLCanvasElement, { image, report, rects }: ListShot) {
  const ctx = node.getContext("2d")
  if (!ctx) throw new Error("Missing image canvas")
  const style = getComputedStyle(document.body)
  ctx.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0)
  ctx.strokeStyle = style.getPropertyValue(report.confirmed ? "--ok" : "--warn")
  ctx.lineWidth = Math.max(2, image.width / 180)
  ctx.setLineDash(report.confirmed ? [] : [8, 4])
  for (const rect of rects) ctx.strokeRect(...previewRect(rect, image))
}

// Keep the original pixels at the top left so tile positions can be checked
// without undoing a resize. The footer describes this frame, even after a sync.
export function analysisPng(shot: ListShot) {
  const { image, report } = shot
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Missing image canvas")
  const style = getComputedStyle(document.body)
  const lines = summary(report).split("\n")
  const font = `16px ${style.fontFamily}`
  ctx.font = font
  const textWidth = Math.max(...lines.map(line => ctx.measureText(line).width))
  canvas.width = Math.max(image.width, Math.ceil(textWidth) + 32)
  canvas.height = image.height + lines.length * 26 + 24
  ctx.fillStyle = style.getPropertyValue("--background")
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  drawShot(canvas, shot)
  ctx.font = font
  ctx.textBaseline = "middle"
  for (const [i, line] of lines.entries()) {
    ctx.fillStyle = style.getPropertyValue(i === 0 ? "--info" : "--foreground")
    ctx.fillText(line, 16, image.height + 25 + i * 26)
  }
  const png = canvas.toDataURL("image/png").split(",")[1]
  if (!png) throw new Error("Could not render artifact list")
  return png
}
