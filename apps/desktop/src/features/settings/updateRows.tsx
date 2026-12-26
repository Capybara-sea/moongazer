// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ROW_BUTTON, Row, Segments } from "@/components/SettingRow"
import { Switch } from "@/components/Switch"
import { text } from "@/i18n"
import { type SourceProbe, UPDATE_ROUTES } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useUpdateStore } from "@/stores/updateStore"

const t = text.settings

const ROUTES = UPDATE_ROUTES.map(route => ({ value: route, label: t.updateRoutes[route] }))

export function AutoCheckRow() {
  const autoCheck = useUpdateStore(s => s.autoCheck)
  const disabled = useUpdateStore(s => s.status === "disabled")
  return (
    <Row title={text.update.autoCheck} hint={text.update.autoCheckHint}>
      <Switch
        checked={autoCheck}
        label={text.update.autoCheck}
        disabled={disabled}
        onChange={on => useUpdateStore.getState().setAutoCheck(on)}
      />
    </Row>
  )
}

/** Where updates come from; the welcome guide shows it too. */
export function UpdateRouteRow() {
  const route = useUpdateStore(s => s.route)
  return (
    <Segments
      label={t.updateRoute}
      hint={t.updateRouteHint}
      value={route}
      options={ROUTES}
      onPick={picked => useUpdateStore.getState().setRoute(picked)}
    />
  )
}

/** Bytes a second as KB/s under a megabyte, else MB/s with one decimal. */
export function formatSpeed(bytes: number) {
  return bytes < 1 << 20
    ? `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB/s`
    : `${(bytes / (1 << 20)).toFixed(1)} MB/s`
}

/** One source's answer: its newest version and speed, or why it could not be reached. */
export function probeLine(probe: SourceProbe) {
  const name = t.updateRoutes[probe.source]
  if (probe.version === null) return t.probeFailed(name, probe.error ?? "")
  if (probe.speed === null) return t.probeNoDownload(name, probe.version, probe.error ?? "")
  return t.probeOk(name, probe.version, formatNumber(probe.millis ?? 0), formatSpeed(probe.speed))
}

/** Tries both sources on demand: whether each answers, and how fast it downloads. */
export function UpdateProbeRow() {
  const { running, probes, error } = useUpdateStore(s => s.test)
  return (
    <Row
      title={t.probe}
      hint={t.probeHint}
      detail={
        probes?.length ? (
          <span className="flex select-text flex-col gap-0.5">
            {probes.map(p => (
              <span key={p.source} className={cn(p.speed === null && "text-(--err)")}>
                {probeLine(p)}
              </span>
            ))}
          </span>
        ) : null
      }
      error={error && text.withReason(t.probeError, error)}
    >
      <Button
        variant="outline"
        isDisabled={running}
        onPress={() => void useUpdateStore.getState().testSources()}
        className={cn(ROW_BUTTON, "min-w-22")}
      >
        {running ? t.probing : t.probeButton}
      </Button>
    </Row>
  )
}
