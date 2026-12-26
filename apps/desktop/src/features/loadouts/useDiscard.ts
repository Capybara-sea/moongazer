// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useRef } from "react"
import { useAnalysis } from "@/components/loadouts/useAnalysis"
import type { DiscardSummary } from "@/domain/loadouts/discard"
import type { EnhancementInput } from "@/domain/loadouts/enhancement"
import { useCurrentSnapshot } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"
import { useGearStore } from "@/stores/gearStore"
import { useGear } from "@/stores/useGear"

export function useDiscard(data?: EnhancementInput) {
  const { snapshot, entry, selected } = useCurrentSnapshot()
  const outdated = useCaptureStore(s => s.status?.problem?.kind === "dataOutdated")
  const { marks } = useGear()
  const loaded = useGearStore(s => s.status === "ready" && s.uid === snapshot?.uid)
  const kept = useMemo(
    () => new Set(Object.keys(marks).filter(key => marks[key] === "keep")),
    [marks],
  )
  const saved = entry?.status === "ready" ? entry.account : undefined
  const incomplete =
    !snapshot ||
    !loaded ||
    !saved ||
    snapshot.review ||
    outdated ||
    !saved.characters.length ||
    saved.characters.length !== snapshot.summary.characters ||
    saved.artifacts.length !== snapshot.summary.artifacts
  const study = useMemo(
    () => (data && !incomplete ? { kind: "salvage" as const, data: { ...data, kept } } : undefined),
    [data, incomplete, kept],
  )
  const result = useAnalysis(study)
  const report = result?.kind === "salvage" ? result.report : undefined
  const failed = result?.kind === "failed"
  // A change can move every inventory index. Keep only the counts while
  // the worker is busy, never an old row or a result from another session.
  const source =
    study && snapshot && !failed
      ? `${snapshot.uid}/${snapshot.session}/${selected ?? (snapshot.session ? "live" : snapshot.id)}`
      : undefined
  const last = useRef<{ source: string; summary: DiscardSummary }>(undefined)
  useEffect(() => {
    if (!source || last.current?.source !== source) last.current = undefined
    if (source && report) {
      const { count, roster, reviewed, bySet, bySlot } = report
      last.current = { source, summary: { count, roster, reviewed, bySet, bySlot } }
    }
  }, [source, report])
  const summary =
    report ?? (source && last.current?.source === source ? last.current.summary : undefined)
  return { incomplete, report, summary, failed }
}
