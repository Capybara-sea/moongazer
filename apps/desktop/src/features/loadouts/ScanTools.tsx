// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Camera, ClipboardCopy, FileDown, ListFilter, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { ListShot, ScanReport } from "@/domain/loadouts/scanReport"
import { text } from "@/i18n"
import { revealFile, saveShareImage } from "@/lib/backend/wishes"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { analysisPng, drawShot, summary, totals } from "./scanImage"

const state = useLoadoutStore.getState
const t = text.loadouts
const s = t.scanData

function Report({ report }: { report: ScanReport }) {
  const [message, setMessage] = useState("")
  const body = summary(report)
  async function copy() {
    try {
      await navigator.clipboard.writeText(body)
      setMessage(s.copied)
    } catch {
      setMessage(s.copyFailed)
    }
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p className="tabular select-text whitespace-pre-line text-[13px] leading-relaxed">{body}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" className="btn-s text-[12px]" onPress={copy}>
          <ClipboardCopy className="size-3.5" />
          {s.copy}
        </Button>
        <span role="status" className="text-[12px] text-muted">
          {message}
        </span>
      </div>
    </div>
  )
}

function Shot({ shot }: { shot: ListShot }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const { image, report } = shot
  const title = image.bounds[2] === 1 ? s.fullImage : s.image
  useEffect(() => {
    const node = canvas.current
    if (node) drawShot(node, shot)
  }, [shot])
  async function save() {
    if (!canvas.current || saving) return
    setSaving(true)
    setMessage("")
    try {
      const png = analysisPng(shot)
      if (await saveShareImage(png, "moongazer-artifacts.png")) setMessage(s.saved)
    } catch {
      setMessage(s.saveFailed)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="flex w-full flex-wrap items-start gap-4 rounded-xl bg-surface-secondary p-3">
      <canvas
        aria-label={title}
        ref={canvas}
        width={image.width}
        height={image.height}
        className="max-h-[440px] max-w-full rounded-lg object-contain"
      />
      <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-[14px]">{title}</h3>
          <Button
            isIconOnly
            variant="ghost"
            className="btn-s"
            aria-label={s.dismiss}
            onPress={() => state().filter({ shot: undefined })}
          >
            <X className="size-4" />
          </Button>
        </div>
        <Report report={report} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-s text-[12px]"
            onPress={save}
            isDisabled={saving}
          >
            <FileDown className="size-3.5" />
            {s.save}
          </Button>
          {shot.path && (
            <Button
              variant="outline"
              className="btn-s text-[12px]"
              onPress={() => {
                if (shot.path) void revealFile(shot.path).catch(() => setMessage(s.openFailed))
              }}
            >
              {s.showFile}
            </Button>
          )}
          <span role="status" className="text-muted text-[12px]">
            {message}
          </span>
        </div>
      </div>
    </div>
  )
}

export function ScanTools() {
  const [open, setOpen] = useState(false)
  const counts = useLoadoutStore(store => store.scanCounts)
  const report = useLoadoutStore(store => store.scanReport)
  const request = useLoadoutStore(store => store.shotRequest)
  const checking = useLoadoutStore(store => !!store.tileCheck)
  const shot = useLoadoutStore(store => store.shot)
  const error = useLoadoutStore(store => store.shotError)
  return (
    <div className="flex w-full min-w-0 flex-col gap-2 border-separator border-t pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          className="btn-s text-[13px]"
          isDisabled={checking}
          onPress={() => {
            if (request) state().filter({ shotRequest: undefined })
            else
              state().filter({ shotRequest: { expires: Date.now() + 20000 }, shotError: undefined })
          }}
        >
          <Camera className="size-4" />
          {request ? s.cancel : s.capture}
        </Button>
        <Button
          variant="outline"
          className="btn-s text-[13px]"
          aria-expanded={open}
          onPress={() => setOpen(!open)}
        >
          <ListFilter className="size-4" />
          {open ? s.hide : s.read}
        </Button>
        {counts && (
          <span className="tabular text-[12px] text-muted">
            {s.all} · {totals(counts)}
          </span>
        )}
      </div>
      <p role="status" className="text-[12px] leading-relaxed text-muted">
        {request ? s.wait : s.help}
      </p>
      {error && (
        <p role="alert" className="text-[13px] text-(--warn)">
          {error}
        </p>
      )}
      {open &&
        (report ? <Report report={report} /> : <p className="text-[13px] text-muted">{s.empty}</p>)}
      {shot && <Shot key={shot.report.at} shot={shot} />}
    </div>
  )
}
