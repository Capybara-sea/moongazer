// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { CloudDownload } from "lucide-react"
import { type FormEvent, useEffect, useId, useRef, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { ITEM_IDS } from "@/domain/wishes"
import { text } from "@/i18n"
import {
  beginHutaoRestore,
  cancelHutaoRestore,
  loginHutaoRestore,
  restoreHutaoWishes,
} from "@/lib/backend/hutao"
import { toBackendError } from "@/lib/backend/shared"
import { formatNumber } from "@/lib/format"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useWishStore } from "@/stores/wishStore"
import { HutaoBusy, HutaoDialog, hutaoUidLabel } from "./HutaoDialog"
import { ROW_BUTTON } from "./parts"

const t = text.hutao.cloud
const field =
  "mg-field h-9 rounded-[9px] border bg-(--field-background) px-2.5 text-foreground disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:text-muted"

type Step =
  | { kind: "login" }
  | { kind: "select"; entries: Awaited<ReturnType<typeof loginHutaoRestore>> }
  | { kind: "result"; results: Awaited<ReturnType<typeof restoreHutaoWishes>> }

export function HutaoCloudRestore() {
  const formId = useId()
  const attempt = useRef<string | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  // The last step stays rendered while the dialog fades out.
  const [shown, setShown] = useState<Step | null>(step)
  if (step && step !== shown) setShown(step)
  const view = step ?? shown
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const masked = useAppearanceStore(state => state.maskUid)

  useEffect(
    () => () => {
      const id = attempt.current
      attempt.current = null
      // Best effort: the next preview or login replaces the session anyway.
      if (id) void cancelHutaoRestore(id).catch(() => {})
    },
    [],
  )

  function leave(next: Step | null = null) {
    const id = attempt.current
    attempt.current = null
    // Best effort: the next preview or login replaces the session anyway.
    if (id) void cancelHutaoRestore(id).catch(() => {})
    setStep(next)
    // Closing keeps the last state so the fade-out shows what was there.
    if (next === null) return
    setSelected(new Set())
    setError(null)
    setBusy(false)
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const emailField = form.elements.namedItem("email")
    const passwordField = form.elements.namedItem("password")
    if (!(emailField instanceof HTMLInputElement) || !(passwordField instanceof HTMLInputElement)) {
      return
    }
    const id = crypto.randomUUID()
    attempt.current = id
    setBusy(true)
    setError(null)
    const email = emailField.value
    const password = passwordField.value
    passwordField.value = ""
    try {
      await beginHutaoRestore(id)
      if (attempt.current !== id) {
        // Best effort: the next preview or login replaces the session anyway.
        void cancelHutaoRestore(id).catch(() => {})
        return
      }
      const entries = await loginHutaoRestore(id, email, password)
      if (attempt.current !== id) return
      setStep({ kind: "select", entries })
    } catch (failed) {
      if (attempt.current === id)
        setError(t.errors[toBackendError(failed).kind] ?? text.hutao.failed)
    } finally {
      if (attempt.current === id) setBusy(false)
    }
  }

  async function restore() {
    const id = attempt.current
    if (!id || busy || selected.size === 0) return
    setBusy(true)
    setError(null)
    try {
      const results = await restoreHutaoWishes(id, [...selected], ITEM_IDS)
      const wishes = useWishStore.getState()
      void wishes.refreshUids()
      if (wishes.uid !== null && results.some(result => result.uid === wishes.uid)) {
        void wishes.load(wishes.uid, true)
      }
      if (attempt.current === id) setStep({ kind: "result", results })
    } catch (failed) {
      if (attempt.current !== id) return
      const { kind } = toBackendError(failed)
      if (kind === "sessionExpired" || kind === "invalidSelection") leave({ kind: "login" })
      setError(t.errors[kind] ?? text.hutao.failed)
    } finally {
      if (attempt.current === id) setBusy(false)
    }
  }

  return (
    <>
      <Button variant="outline" className={ROW_BUTTON} onPress={() => leave({ kind: "login" })}>
        <CloudDownload aria-hidden className="size-[15px]" />
        {t.start}
      </Button>
      <HutaoDialog
        open={step !== null}
        title={view?.kind === "result" ? t.result : t.title}
        busy={busy}
        className="w-[480px]"
        onClose={() => leave()}
        footer={
          <>
            {view?.kind === "select" && !busy && (
              <Button variant="tertiary" onPress={() => leave({ kind: "login" })}>
                {t.switchAccount}
              </Button>
            )}
            <Button
              variant={view?.kind === "result" ? "secondary" : "tertiary"}
              onPress={() => leave()}
            >
              {view?.kind === "result" ? text.hutao.close : text.hutao.cancel}
            </Button>
            {view?.kind === "login" && (
              <Button type="submit" form={formId} isDisabled={busy}>
                {t.login}
              </Button>
            )}
            {view?.kind === "select" && view.entries.length > 0 && (
              <Button isDisabled={busy || selected.size === 0} onPress={() => void restore()}>
                {t.restore}
              </Button>
            )}
          </>
        }
      >
        {busy && <HutaoBusy label={view?.kind === "login" ? t.loggingIn : t.restoring} />}
        {error && (
          <p role="alert" className="text-(--err)">
            {error}
          </p>
        )}
        {view?.kind === "login" && (
          <form id={formId} onSubmit={login} autoComplete="off" className="grid gap-3">
            <label className="grid gap-1.5">
              <span className="text-muted">{t.email}</span>
              <input name="email" type="email" required disabled={busy} className={field} />
            </label>
            <label className="grid gap-1.5">
              <span className="text-muted">{t.password}</span>
              <input name="password" type="password" required disabled={busy} className={field} />
            </label>
          </form>
        )}
        {view?.kind === "select" &&
          (view.entries.length === 0 ? (
            <p className="text-muted">{t.empty}</p>
          ) : (
            <fieldset disabled={busy} className="grid gap-2">
              <legend className="mb-2">{t.choose}</legend>
              {view.entries.map(entry => (
                <CheckboxField
                  key={entry.uid}
                  checked={selected.has(entry.uid)}
                  label={`${hutaoUidLabel(entry.uid, masked)} · ${text.hutao.records(formatNumber(entry.itemCount))}`}
                  onChange={checked =>
                    setSelected(current => {
                      const next = new Set(current)
                      if (checked && next.size < 100) next.add(entry.uid)
                      if (!checked) next.delete(entry.uid)
                      return next
                    })
                  }
                />
              ))}
            </fieldset>
          ))}
        {view?.kind === "result" && (
          <ul className="flex flex-col gap-2" aria-live="polite">
            {view.results.map(result => (
              <li key={result.uid} className="border-(--separator) border-b pb-2">
                <p className="font-medium">{hutaoUidLabel(result.uid, masked)}</p>
                <p className="text-xs text-muted">
                  {t.resultLine(formatNumber(result.added), formatNumber(result.known))}
                </p>
                {result.unknownItems > 0 && (
                  <p className="text-xs text-muted">
                    {text.hutao.unknownItems(formatNumber(result.unknownItems))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </HutaoDialog>
    </>
  )
}
