// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { StatusDot } from "@/components/StatusDot"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { coreSyncEnabled, useCaptureStore } from "@/stores/captureStore"
import { PHASE_TONE, problemNote, summaryText } from "./states"

export function CoreSyncControl({ className }: { className?: string }) {
  const status = useCaptureStore(s => s.status)
  const busy = useCaptureStore(s => s.busy)
  const error = useCaptureStore(s => s.error)
  const loadError = useCaptureStore(s => s.loadError)
  const phase = status?.phase
  const detail =
    error ??
    loadError ??
    (status?.phase === "interrupted" ? summaryText(status) : status && problemNote(status))
  const label = text.settings.core.autoSync
  return (
    <div className={cn("flex items-center justify-between gap-6", className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{label}</span>
        <span className="text-[12px] text-muted" aria-live="polite">
          {phase ? (
            <StatusDot tone={PHASE_TONE[phase]}>{text.sync.phases[phase]}</StatusDot>
          ) : (
            text.settings.core.checking
          )}
        </span>
        {detail && (
          <span className="select-text text-[12px] text-(--err)" role="status">
            {detail}
          </span>
        )}
      </div>
      <Switch
        checked={coreSyncEnabled(status)}
        disabled={!status || busy || phase === "starting"}
        label={label}
        onChange={on => void useCaptureStore.getState().setCoreSync(on)}
      />
    </div>
  )
}
