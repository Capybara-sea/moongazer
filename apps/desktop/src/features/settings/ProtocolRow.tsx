// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { useEffect, useRef, useState } from "react"
import { text } from "@/i18n"
import { type ProtocolStatus, protocolStatus, registerProtocol } from "@/lib/backend/protocol"
import { toBackendError } from "@/lib/backend/shared"
import { HutaoDialog } from "./HutaoDialog"
import { ROW_BUTTON, Row } from "./parts"

const t = text.settings.protocol
const pathStyle = "block select-text break-all font-mono"

export function ProtocolRow() {
  const [status, setStatus] = useState<ProtocolStatus | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    let active = true
    setBusy(true)
    setError(null)
    setConfirm(false)
    protocolStatus()
      .then(
        next => {
          if (active) setStatus(next)
        },
        e => {
          if (active) {
            setStatus(null)
            setError(toBackendError(e).message)
          }
        },
      )
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [])

  // After every write attempt, including a conflict during confirmation,
  // re-read the registry so the status and next action describe reality.
  async function update(write: boolean, old: string | null = null) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setConfirm(false)
    setError(null)
    try {
      if (write) await registerProtocol(old)
    } catch (e) {
      setError(text.withReason(t.failed, toBackendError(e).message))
    }
    try {
      setStatus(await protocolStatus())
    } catch (e) {
      setStatus(null)
      setError(toBackendError(e).message)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  const assoc = status?.association
  const checkOnly = !assoc || assoc.kind === "conflict"
  const path =
    assoc?.kind === "current" ? status?.currentPath : assoc && "path" in assoc ? assoc.path : null
  return (
    <>
      <Row
        title={t.title}
        hint={t.hint}
        error={error}
        detail={
          <>
            <span role="status">
              {assoc ? t.states[assoc.kind] : busy ? t.checking : t.unavailable}
            </span>
            {path && <span className={pathStyle}>{path}</span>}
            {status?.portable && <span className="block">{t.portable}</span>}
          </>
        }
      >
        <Button
          variant="outline"
          className={ROW_BUTTON}
          isDisabled={busy}
          onPress={() => {
            if (assoc?.kind === "otherCopy") setConfirm(true)
            else void update(!checkOnly)
          }}
        >
          {checkOnly ? t.retry : t.register}
        </Button>
      </Row>
      {status && assoc?.kind === "otherCopy" && confirm && (
        <HutaoDialog
          open
          title={t.switchTitle}
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button variant="outline" onPress={() => setConfirm(false)}>
                {text.hutao.cancel}
              </Button>
              <Button onPress={() => void update(true, assoc.path)}>{t.switchButton}</Button>
            </>
          }
        >
          <p>{t.switchHint}</p>
          <p>
            {t.previous}
            <span className={pathStyle}>{assoc.path}</span>
          </p>
          <p>
            {t.next}
            <span className={pathStyle}>{status.currentPath}</span>
          </p>
        </HutaoDialog>
      )}
    </>
  )
}
