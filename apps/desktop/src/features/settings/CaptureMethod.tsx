// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, toast } from "@heroui/react"
import { Download, ExternalLink, LoaderCircle } from "lucide-react"
import { useEffect } from "react"
import { ROW_BUTTON, Row, Segments } from "@/components/SettingRow"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { type CaptureMethod, onNpcapInstall, openNpcapPage } from "@/lib/backend/sync"
import { useCaptureMethodStore } from "@/stores/captureMethodStore"

const t = text.settings

const METHODS: readonly CaptureMethod[] = ["auto", "pktmon", "compatible", "npcap"]
const OPTIONS = METHODS.map(value => ({ value, label: t.captureMethods[value] }))

/** How the sync helper captures, and Npcap's install when it is picked. */
export function CaptureMethodRows() {
  const method = useCaptureMethodStore(s => s.method)
  const error = useCaptureMethodStore(s => s.error)
  useEffect(() => {
    void useCaptureMethodStore.getState().load()
  }, [])
  return (
    <>
      <Segments
        label={t.captureMethod}
        value={method ?? "auto"}
        options={OPTIONS}
        onPick={picked => void useCaptureMethodStore.getState().setMethod(picked)}
        hint={
          error
            ? text.withReason(t.saveFailed, error)
            : `${t.captureMethodHints[method ?? "auto"]}${t.captureMethodNote}`
        }
        disabledHint={method === null && !error ? t.captureMethodHints.auto : undefined}
      />
      {method === "npcap" && <NpcapRow />}
    </>
  )
}

function NpcapRow() {
  const installed = useCaptureMethodStore(s => s.npcapInstalled)
  const installing = useCaptureMethodStore(s => s.installing)
  const failure = useCaptureMethodStore(s => s.installError)
  useEffect(() => {
    const listening = onNpcapInstall(step => useCaptureMethodStore.getState().setInstallStep(step))
    return () => {
      void listening.then(stop => stop())
    }
  }, [])
  // Notices an install done by hand from npcap.com.
  useEffect(() => {
    if (installed) return
    const timer = window.setInterval(() => void useCaptureMethodStore.getState().recheck(), 3000)
    return () => window.clearInterval(timer)
  }, [installed])
  let detail: string = installed ? t.npcapInstalled : t.npcapMissing
  if (installing) detail = t.npcapSteps[installing]
  let error: string | null = null
  if (failure) {
    const e = t.npcapErrors
    if (failure.kind === "download") error = text.withReason(e.download, failure.message)
    else if (failure.kind === "unsigned") error = e.unsigned
    else if (failure.kind === "declined") error = e.declined
    else if (failure.kind === "notInstalled") error = e.notInstalled
    else error = text.withReason(e.failed, failure.message)
  }
  const manual = !installed && (installing === "downloading" || failure?.kind === "download")
  return (
    <Row
      title={t.npcap}
      hint={t.npcapHint}
      detail={
        <>
          {detail}
          {manual && <ManualHint />}
        </>
      }
      error={error}
    >
      {!installed && (
        <Button
          variant="outline"
          isDisabled={installing !== null}
          onPress={() => void useCaptureMethodStore.getState().install()}
          className={ROW_BUTTON}
        >
          {installing ? (
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <Download className="size-4" aria-hidden />
          )}
          {t.npcapInstall}
        </Button>
      )}
    </Row>
  )
}

/** When our download is slow or failed: get it from npcap.com by hand. */
function ManualHint() {
  return (
    <span className="block">
      {t.npcapManual}
      <button
        type="button"
        onClick={() => {
          openNpcapPage().catch((error: unknown) => {
            toast(t.npcapOpenFailed, {
              description: toBackendError(error).message,
              variant: "danger",
              timeout: 0,
            })
          })
        }}
        className="ml-1 inline-flex cursor-pointer items-center gap-1 text-(--accent-text) hover:underline"
      >
        {t.npcapOpenPage}
        <ExternalLink aria-hidden className="size-3" />
      </button>
    </span>
  )
}
