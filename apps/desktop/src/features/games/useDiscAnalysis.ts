// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useState } from "react"
import type { DiscAnalysis, DiscRequest } from "@/domain/discAnalysis"
import DiscWorker from "@/domain/discAnalysis.worker?worker"
import type { DiscSettings } from "@/domain/discPolicy"
import { catalogDisc } from "@/domain/discRecognition"
import { entry } from "@/domain/gameCatalog"
import type { GameProfile } from "@/lib/backend/games"
import { useDiscStrategyStore } from "@/stores/discStrategyStore"

type Inventory = GameProfile["inventory"]
type Result = DiscAnalysis | null
type Job = {
  settings: DiscSettings
  worker: Worker
  result?: Result
  listeners: Set<(value: Result) => void>
}

// The overlay and inventory use the same job, never one per recognized frame.
// Inventory objects are immutable and replaced on import or profile refresh.
const jobs = new WeakMap<Inventory, Job>()
function start(inventory: Inventory, settings: DiscSettings) {
  const worker = new DiscWorker()
  const job: Job = { settings, worker, listeners: new Set() }
  const input: DiscRequest = {
    gear: inventory.gear.map(catalogDisc),
    settings,
    complete: inventory.fullDiscs,
    attendant: inventory.weapons.some(
      w =>
        !w.ownerUnknown &&
        w.owner &&
        entry("zzz", "characters", w.owner)?.id === "1571" &&
        entry("zzz", "weapons", w.key)?.id === "14157",
    ),
  }
  function finish(answer: Result) {
    worker.terminate()
    job.result = answer
    if (answer === null && jobs.get(inventory) === job) jobs.delete(inventory)
    for (const receive of job.listeners) receive(answer)
  }
  worker.onmessage = (event: MessageEvent<DiscAnalysis>) => finish(event.data)
  worker.onerror = () => finish(null)
  worker.postMessage(input)
  jobs.set(inventory, job)
  return job
}

export function useDiscAnalysis(inventory?: Inventory) {
  const settings = useDiscStrategyStore(s => s.settings)
  const [last, setLast] = useState<{
    settings: DiscSettings
    inventory: Inventory
    result: Result
  }>()
  useEffect(() => {
    if (!inventory?.gear.length) return
    function receive(result: Result) {
      if (inventory) setLast({ inventory, settings, result })
    }
    let job = jobs.get(inventory)
    if (!job || job.settings !== settings) {
      job?.worker.terminate()
      job = start(inventory, settings)
    }
    const current = job
    if (current.result !== undefined) receive(current.result)
    else current.listeners.add(receive)
    return () => {
      current.listeners.delete(receive)
      if (!current.listeners.size && current.result === undefined) {
        current.worker.terminate()
        if (jobs.get(inventory) === current) jobs.delete(inventory)
      }
    }
  }, [inventory, settings])
  return last?.inventory === inventory && last?.settings === settings ? last.result : undefined
}
