// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useState } from "react"
import { text } from "@/i18n"
import { probeUpdateSources, type SourceProbe, toBackendError } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { UPDATE_ROUTES, useUpdateStore } from "@/stores/updateStore"
import { Segments } from "./parts"

const t = text.settings

const ROUTES = UPDATE_ROUTES.map(route => ({ value: route, label: t.updateRoutes[route] }))

/** Where updates come from; the settings page and the welcome guide both show it. */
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
  const [running, setRunning] = useState(false)
  const [probes, setProbes] = useState<SourceProbe[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const probe = async () => {
    setRunning(true)
    setError(null)
    try {
      setProbes(await probeUpdateSources())
    } catch (e) {
      setError(toBackendError(e).message)
    } finally {
      setRunning(false)
    }
  }
  return (
    <div className="flex items-center justify-between gap-6 border-(--separator) border-t py-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium text-sm">{t.probe}</span>
        <span className="text-[12px] text-muted">{t.probeHint}</span>
        {probes?.map(p => (
          <span
            key={p.source}
            className={cn(
              "select-text text-[12px] tabular-nums",
              p.speed === null ? "text-(--err)" : "text-muted",
            )}
          >
            {probeLine(p)}
          </span>
        ))}
        {error && <span className="select-text text-[12px] text-(--err)">{error}</span>}
      </div>
      <Button
        variant="secondary"
        isDisabled={running}
        onPress={() => void probe()}
        className="h-9 flex-none rounded-[9px] px-3.5 text-[13px]"
      >
        {running ? t.probing : t.probeButton}
      </Button>
    </div>
  )
}
