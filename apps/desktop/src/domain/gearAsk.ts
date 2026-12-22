// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Asking the gear worker, which has the search and miao-plugin's entries: the page loads neither. */

import { askWorker, lastingWorker } from "@/lib/worker"
import type { GearAsk, GearJobs } from "./gearWorker"

const make = () => new Worker(new URL("./gearWorker.ts", import.meta.url), { type: "module" })

export const askTeam = (ask: GearJobs["team"]["ask"]) =>
  askWorker<GearJobs["team"]["answer"]>(make, { job: "team", ...ask } satisfies GearAsk)

/** Kept while a character is looked at: every piece tried asks again. */
const soloWorker = lastingWorker(make)
export const askSolo = (ask: GearJobs["solo"]["ask"]) =>
  soloWorker.ask<GearJobs["solo"]["answer"]>({ job: "solo", ...ask } satisfies GearAsk)
export const endSolo = soloWorker.end

export const askMarks = (ask: GearJobs["marks"]["ask"]) =>
  askWorker<GearJobs["marks"]["answer"]>(make, { job: "marks", ...ask } satisfies GearAsk)

export const askGoals = (ask: GearJobs["goals"]["ask"]) =>
  askWorker<GearJobs["goals"]["answer"]>(make, { job: "goals", ...ask } satisfies GearAsk)
