// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { CloudDownload, LoaderCircle } from "lucide-react"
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
import { HutaoDialog, hutaoUidLabel } from "./HutaoDialog"
import { ROW_BUTTON } from "./parts"

const t = text.hutao.cloud
const field =
  "h-9 rounded-[9px] border border-(--field-border) bg-(--field-background) px-3 text-foreground focus-visible:outline-2 focus-visible:outline-(--focus) disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:text-muted"

type Step =
  | { kind: "login" }
  | { kind: "select"; entries: Awaited<ReturnType<typeof loginHutaoRestore>> }
  | { kind: "result"; results: Awaited<ReturnType<typeof restoreHutaoWishes>> }

export function HutaoCloudRestore() {
  const formId = useId()
  const attempt = useRef<string | null>(null)
  const [step, setStep] = useState<Step | null>(null)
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
        title={step?.kind === "result" ? t.result : t.title}
        busy={busy}
        onClose={() => leave()}
        footer={
          <>
            {step?.kind === "select" && !busy && (
              <Button variant="tertiary" onPress={() => leave({ kind: "login" })}>
                {t.switchAccount}
              </Button>
            )}
            <Button variant="secondary" onPress={() => leave()}>
              {step?.kind === "result" ? text.hutao.close : text.hutao.cancel}
            </Button>
            {step?.kind === "login" && (
              <Button type="submit" form={formId} isDisabled={busy}>
                {t.login}
              </Button>
            )}
            {step?.kind === "select" && step.entries.length > 0 && (
              <Button isDisabled={busy || selected.size === 0} onPress={() => void restore()}>
                {t.restore}
              </Button>
            )}
          </>
        }
      >
        {error && (
          <p role="alert" className="text-(--err)">
            {error}
          </p>
        )}
        {busy && (
          <p role="status" className="flex items-center gap-2 text-muted">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            {step?.kind === "login" ? t.loggingIn : t.restoring}
          </p>
        )}
        {step?.kind === "login" && (
          <form id={formId} onSubmit={login} autoComplete="off" className="grid gap-3">
            <label className="grid gap-1.5">
              {t.email}
              <input name="email" type="email" required disabled={busy} className={field} />
            </label>
            <label className="grid gap-1.5">
              {t.password}
              <input name="password" type="password" required disabled={busy} className={field} />
            </label>
          </form>
        )}
        {step?.kind === "select" &&
          (step.entries.length === 0 ? (
            <p>{t.empty}</p>
          ) : (
            <fieldset disabled={busy} className="grid gap-2">
              <legend className="mb-2">{t.choose}</legend>
              {step.entries.map(entry => (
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
        {step?.kind === "result" && (
          <ul className="grid gap-2">
            {step.results.map(result => (
              <li key={result.uid} className="rounded-[9px] border border-border px-3 py-2">
                <p className="font-medium">{hutaoUidLabel(result.uid, masked)}</p>
                <p className="text-muted">
                  {t.resultLine(formatNumber(result.added), formatNumber(result.known))}
                </p>
                {result.unknownItems > 0 && (
                  <p className="text-muted">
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
