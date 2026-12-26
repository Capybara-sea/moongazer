// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useEffect, useState } from "react"
import { Switch } from "@/components/Switch"
import { CoreSyncControl } from "@/features/sync/SyncPanel"
import { text } from "@/i18n"
import {
  type CoreSettings,
  getCoreSettings,
  setCoreKeepRunning,
  startCore,
} from "@/lib/backend/core"
import { toBackendError } from "@/lib/backend/shared"
import { ROW_BUTTON, Row } from "@/components/SettingRow"
import { Section } from "./parts"
import { CaptureMethodRows } from "./CaptureMethod"
import { AutoStartRow, GrantRow } from "./rows"

export function CoreSection() {
  const [settings, setSettings] = useState<CoreSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const t = text.settings.core

  useEffect(() => {
    let active = true
    void getCoreSettings()
      .then(
        result => {
          if (active) setSettings(result)
        },
        (error: unknown) => {
          if (active) setStatusError(toBackendError(error).message)
        },
      )
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const start = async () => {
    setLoading(true)
    setStatusError(null)
    try {
      const status = await startCore()
      setSettings(current => (current ? { ...current, status } : current))
    } catch (error) {
      setStatusError(toBackendError(error).message)
    } finally {
      setLoading(false)
    }
  }

  const change = async (on: boolean) => {
    setSaving(true)
    setSaveError(null)
    try {
      await setCoreKeepRunning(on)
      setSettings(current => (current ? { ...current, keepRunning: on } : current))
    } catch (error) {
      setSaveError(toBackendError(error).message)
    } finally {
      setSaving(false)
    }
  }

  const status = settings?.status
  return (
    <Section title={t.title}>
      <Row
        title={t.status}
        hint={t.statusHint}
        detail={loading ? t.checking : status && t.states[status.state]}
        error={statusError ?? status?.error}
      >
        {status && status.state !== "ready" && (
          <Button
            variant="secondary"
            className={ROW_BUTTON}
            isDisabled={loading}
            onPress={() => void start()}
          >
            {t.start}
          </Button>
        )}
      </Row>
      <Row title={t.keepRunning} hint={t.keepRunningHint} error={saveError}>
        <Switch
          checked={settings?.keepRunning ?? true}
          disabled={!settings || saving}
          label={t.keepRunning}
          onChange={on => void change(on)}
        />
      </Row>
      <CoreSyncControl className="border-(--separator) border-t py-3.5" />
      <AutoStartRow />
      <GrantRow />
      <CaptureMethodRows />
    </Section>
  )
}
