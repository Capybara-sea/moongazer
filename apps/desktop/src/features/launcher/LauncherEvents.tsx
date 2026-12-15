// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button, toast } from "@heroui/react"
import { useEffect, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { text } from "@/i18n"
import { CLIENTS, type Client, onLauncherChange } from "@/lib/backend/launcher"
import { useCaptureStore } from "@/stores/captureStore"
import { useLauncherStore } from "@/stores/launcherStore"
import { useSnapshotStore } from "@/stores/snapshotStore"
import { useWelcomeStore } from "@/stores/welcomeStore"

const t = text.launcher

export function LauncherEvents() {
  const { status, repair, error, refresh, starwardWarning } = useLauncherStore()
  const welcome = useWelcomeStore(s => s.open)
  const autoStart = useCaptureStore(s => s.askAutoStart)
  const ready = useSnapshotStore(s => s.snapshots !== null || !!s.loadError)
  useEffect(() => {
    let active = true
    const check = () => void refresh()
    // Reconcile changes missed while the webview was hidden, on any page.
    window.addEventListener("focus", check)
    const listener = onLauncherChange(check)
    // Subscribe first so that even a game open before Moongazer is observed.
    void listener.then(
      () => {
        if (active) void refresh()
      },
      () => {
        if (active) useLauncherStore.setState({ loadError: "storage" })
      },
    )
    return () => {
      active = false
      window.removeEventListener("focus", check)
      void listener.then(
        stop => stop(),
        () => {},
      )
    }
  }, [refresh])

  useEffect(() => {
    if (starwardWarning) {
      toast(t.starwardFailed, { variant: "warning" })
      useLauncherStore.setState({ starwardWarning: false })
    }
  }, [starwardWarning])

  const detected = status && CLIENTS.find(client => status[client].candidate)
  useEffect(() => {
    if (error && !repair && !detected) {
      toast(error, { variant: "danger" })
      useLauncherStore.setState({ error: null })
    }
  }, [error, repair, detected])
  if (!status) return null
  if (repair) return <PathDialog key={repair} client={repair} candidate={null} />
  if (!ready || welcome || autoStart || !detected) return null
  const candidate = status[detected].candidate
  return candidate ? <PathDialog key={candidate} client={detected} candidate={candidate} /> : null
}

function FilePath({ label, path }: { label: string; path: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="select-text break-all rounded-lg bg-default/50 px-3 py-2 font-mono text-[12px]">
        {path}
      </span>
    </div>
  )
}

/** A null candidate means repairing a launch, not a discovery prompt. */
function PathDialog({ client, candidate }: { client: Client; candidate: string | null }) {
  const { status, editing, error, configure, closeRepair, launch } = useLauncherStore()
  const [silent, setSilent] = useState(false)
  const [open, setOpen] = useState(false)
  const previous = status?.prefs[client].path
  const repair = candidate === null
  // Let other dialogs (e.g. release notes on startup) finish first.
  useEffect(() => {
    const show = () => {
      if (!document.querySelector(".alert-dialog__backdrop")) {
        observer.disconnect()
        setOpen(true)
      }
    }
    const observer = new MutationObserver(show)
    observer.observe(document.body, { childList: true, subtree: true })
    const frame = requestAnimationFrame(show)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  async function answer(save: boolean) {
    if (editing) return
    if (candidate !== null) {
      await configure(client, { kind: "answer", candidate, save, silent: !save && silent })
    } else if (!save) {
      closeRepair()
    } else if (await configure(client, { kind: "pick" })) {
      closeRepair()
      await launch(client)
    }
  }
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={next => {
        if (!next) void answer(false)
      }}
    >
      <AlertDialog.Backdrop isKeyboardDismissDisabled={editing}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[464px] max-w-[calc(100vw-32px)]">
            <AlertDialog.Header>
              <AlertDialog.Icon status={repair ? "warning" : "accent"} />
              <AlertDialog.Heading>
                {repair ? t.missing(t[client]) : t.prompt(t[client])}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto text-[13px]">
              <p>{repair ? t.missingDetail : previous ? t.moved : t.ask}</p>
              {previous && <FilePath label={t.previous} path={previous} />}
              {candidate && <FilePath label={t.detected} path={candidate} />}
              {!repair && (
                <div className="flex">
                  <CheckboxField checked={silent} label={t.silent} onChange={setSilent} />
                </div>
              )}
              {error && (
                <p role="alert" className="text-(--err)">
                  {error}
                </p>
              )}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button isDisabled={editing} variant="tertiary" onPress={() => void answer(false)}>
                {repair ? t.cancel : previous ? t.keep : t.skip}
              </Button>
              <Button isDisabled={editing} variant="primary" onPress={() => void answer(true)}>
                {repair ? t.repair : previous ? t.replace : t.save}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
