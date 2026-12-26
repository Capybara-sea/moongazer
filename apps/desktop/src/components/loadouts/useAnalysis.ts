// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo, useState } from "react"
import AnalysisWorker from "@/domain/loadouts/analysis.worker?worker"
import type { Analysis, Study } from "@/domain/loadouts/ysin"

let instance: Worker | undefined
let nextId = 0

/** Identical builds across unrelated sync batches keep their analysis. Only
 * the inputs needed for a calculation enter the worker. */
export function useAnalysis(study: Study | undefined, run = 0) {
  const input = useMemo(() => JSON.stringify(study), [study])
  const isolated = study?.kind === "odette" || study?.kind === "search" || study?.kind === "salvage"
  const [answer, setAnswer] = useState<{ input: string; run: number; result: Analysis }>()
  useEffect(() => {
    if (!input) return
    const id = ++nextId
    // A full inventory search must be cancellable without dropping overlay requests.
    const worker = isolated || !instance ? new AnalysisWorker() : instance
    if (!isolated) instance = worker
    function receive(event: MessageEvent<{ id: number; result: Analysis }>) {
      if (event.data.id !== id) return
      const { result } = event.data
      if (isolated && !(result.kind === "search" && result.checking)) worker.terminate()
      setAnswer({ input, run, result })
    }
    function failed() {
      worker.terminate()
      if (instance === worker) instance = undefined
      setAnswer({ input, run, result: { kind: "failed" } })
    }
    worker.addEventListener("message", receive)
    worker.addEventListener("error", failed)
    worker.postMessage({ id, study: JSON.parse(input) })
    return () => {
      worker.removeEventListener("message", receive)
      worker.removeEventListener("error", failed)
      if (isolated) worker.terminate()
    }
  }, [input, isolated, run])
  return answer && answer.input === input && answer.run === run ? answer.result : undefined
}
