// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { RotateCw } from "lucide-react"
import { Panel } from "@/components/Panel"
import { StatusDot, type Tone } from "@/components/StatusDot"
import { Switch } from "@/components/Switch"
import { Row } from "@/features/settings/parts"
import { UpdateProbeRow, UpdateRouteRow } from "@/features/settings/updateRows"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { type UpdateStatus, useUpdateStore } from "@/stores/updateStore"
import { SUBPAGES, SubpageLink } from "./subpages"

const TONE: Record<UpdateStatus, Tone> = {
  idle: "idle",
  checking: "idle",
  upToDate: "ok",
  available: "warn",
  downloading: "idle",
  ready: "warn",
  restarting: "idle",
  disabled: "idle",
  error: "bad",
}

const FAILED = {
  check: text.update.checkFailed,
  download: text.update.downloadFailed,
  install: text.update.failed,
}

function percent(downloaded: number, total: number | null) {
  return total ? ` ${Math.min(100, Math.round((downloaded / total) * 100))}%` : ""
}

export function UpdateCard() {
  const status = useUpdateStore(s => s.status)
  const update = useUpdateStore(s => s.update)
  const progress = useUpdateStore(s => s.progress)
  const failed = useUpdateStore(s => s.failed)
  const error = useUpdateStore(s => s.error)
  const autoCheck = useUpdateStore(s => s.autoCheck)
  const version = update?.version ?? ""

  const message = {
    idle: null,
    checking: text.update.checking,
    upToDate: text.update.upToDate,
    available: text.update.available(version),
    downloading:
      text.update.downloading(version) +
      (progress ? percent(progress.downloaded, progress.total) : ""),
    ready: text.update.ready(version),
    restarting: text.update.restarting,
    disabled: text.update.disabled,
    error: `${FAILED[failed ?? "install"]}${error ? `: ${error}` : ""}`,
  }[status]

  const busy = status === "checking" || status === "downloading" || status === "restarting"
  const disabled = status === "disabled"

  return (
    <Panel aria-label={text.update.title}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-semibold text-[15px]">{text.update.title}</h2>
          <span className="text-[12px] text-muted">{text.update.hint}</span>
        </div>
        <SubpageLink to={SUBPAGES.changelog} label={text.changelog.title} />
      </div>
      {message && <StatusDot tone={TONE[status]}>{message}</StatusDot>}
      {update?.notes && (status === "available" || status === "ready") && (
        <p className="glass-inset whitespace-pre-wrap rounded-[10px] bg-surface-secondary px-3 py-2.5 text-[12px]">
          {update.notes}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          isDisabled={busy || disabled}
          onPress={() => useUpdateStore.getState().check()}
          className="h-9 gap-1.5 rounded-[9px] border border-border bg-transparent px-3.5 font-normal text-[13px] text-foreground"
        >
          <RotateCw
            aria-hidden
            className={cn("m-0 size-[15px]", busy && "animate-spin motion-reduce:animate-none")}
          />
          {text.update.check}
        </Button>
        {(status === "available" || status === "ready") && (
          <Button
            onPress={() => useUpdateStore.getState().install()}
            className="h-9 rounded-[9px] px-3.5 font-medium text-[13px]"
          >
            {status === "ready" ? text.update.restart : text.update.openPage}
          </Button>
        )}
      </div>
      {/* The rows as on the settings page; the last one's padding stands in for the card's. */}
      <div className="-mb-3 flex flex-col">
        <Row title={text.update.autoCheck} hint={text.update.autoCheckHint}>
          <Switch
            checked={autoCheck}
            label={text.update.autoCheck}
            disabled={disabled}
            onChange={on => useUpdateStore.getState().setAutoCheck(on)}
          />
        </Row>
        <UpdateRouteRow />
        <UpdateProbeRow />
      </div>
    </Panel>
  )
}
