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
  const status = useLauncherStore(s => s.status)
  const repair = useLauncherStore(s => s.repair)
  const error = useLauncherStore(s => s.error)
  const starwardWarning = useLauncherStore(s => s.starwardWarning)
  const welcome = useWelcomeStore(s => s.open)
  const autoStart = useCaptureStore(s => s.askAutoStart)
  const ready = useSnapshotStore(s => s.snapshots !== null || !!s.loadError)
  useEffect(() => {
    const { refresh } = useLauncherStore.getState()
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
  }, [])

  useEffect(() => {
    if (starwardWarning) {
      toast(t.starwardFailed, { variant: "warning" })
      useLauncherStore.setState({ starwardWarning: false })
    }
  }, [starwardWarning])

  const detected = status && CLIENTS.find(client => status[client].candidate)
  useEffect(() => {
    if (error && !repair && !detected) {
      toast(error, { variant: "danger", timeout: 0 })
      useLauncherStore.setState({ error: null })
    }
  }, [error, repair, detected])
  const client = repair ?? (ready && !welcome && !autoStart ? detected : null)
  return (
    <PathDialog
      question={
        status && client
          ? {
              client,
              candidate: repair ? null : status[client].candidate,
              previous: status.prefs[client].path,
            }
          : null
      }
    />
  )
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

type Question = {
  client: Client
  /** Null when repairing a launch, not asking about a detected game. */
  candidate: string | null
  previous: string | null
}

/** Open while there is a question. */
function PathDialog({ question }: { question: Question | null }) {
  const editing = useLauncherStore(s => s.editing)
  const error = useLauncherStore(s => s.error)
  const [silent, setSilent] = useState(false)
  const [open, setOpen] = useState(false)
  // The last one stays rendered while the dialog fades out.
  const [shown, setShown] = useState<Question | null>(null)
  const client = question?.client
  const candidate = question?.candidate ?? null
  const previous = question?.previous ?? null
  useEffect(() => {
    if (!client) return
    // Let other dialogs (e.g. release notes on startup) finish first.
    const show = () => {
      if (document.querySelector(".alert-dialog__backdrop")) return
      observer.disconnect()
      setShown({ client, candidate, previous })
      setSilent(false)
      setOpen(true)
    }
    const observer = new MutationObserver(show)
    observer.observe(document.body, { childList: true, subtree: true })
    const frame = requestAnimationFrame(show)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      setOpen(false)
    }
  }, [client, candidate, previous])

  const repair = shown?.candidate === null
  const replaces = !!shown?.previous
  async function answer(save: boolean) {
    const { configure, closeRepair, launch } = useLauncherStore.getState()
    if (editing || !shown) return
    const { client, candidate } = shown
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
                {shown && (repair ? t.missing : t.prompt)(t[shown.client])}
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto text-[13px]">
              <p>{repair ? t.missingDetail : replaces ? t.moved : t.ask}</p>
              {shown?.previous && <FilePath label={t.previous} path={shown.previous} />}
              {shown?.candidate && <FilePath label={t.detected} path={shown.candidate} />}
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
                {repair ? t.cancel : replaces ? t.keep : t.skip}
              </Button>
              <Button isDisabled={editing} variant="primary" onPress={() => void answer(true)}>
                {repair ? t.repair : replaces ? t.replace : t.save}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
