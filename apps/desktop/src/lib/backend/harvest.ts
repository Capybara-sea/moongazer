// SPDX-License-Identifier: MIT

import { call, isNumber, isRecord, isStrings, protocolError } from "./shared"

export type HarvestChange = {
  path: string[]
  label?: string
  increased: number
  decreased: number
  added: number
  removed: number
  changed: number
  artifact_details?: { before?: unknown; after?: unknown }[]
}

function isChange(value: unknown): value is HarvestChange {
  return (
    isRecord(value) &&
    isStrings(value.path) &&
    (value.label === undefined || typeof value.label === "string") &&
    isNumber(value.increased) &&
    isNumber(value.decreased) &&
    isNumber(value.added) &&
    isNumber(value.removed) &&
    isNumber(value.changed) &&
    (value.artifact_details === undefined ||
      (Array.isArray(value.artifact_details) && value.artifact_details.every(isRecord)))
  )
}

export async function harvestDays(uid: number, from: string, to: string): Promise<string[]> {
  const value = await call("snapshot_days", { uid, from, to })
  if (!isStrings(value)) throw protocolError("days with snapshot records")
  return value
}

export async function dailyHarvest(uid: number, day: string, full: boolean) {
  const value = await call("snapshot_daily", { uid, day, full })
  if (
    !isRecord(value) ||
    !isNumber(value.observations) ||
    !isNumber(value.compared_pairs) ||
    !isNumber(value.incomplete_pairs) ||
    !isNumber(value.unreadable_observations) ||
    !isRecord(value.sections) ||
    !Object.values(value.sections).every(rows => Array.isArray(rows) && rows.every(isChange))
  ) {
    throw protocolError("daily snapshot changes")
  }
  return {
    observations: value.observations,
    compared: value.compared_pairs,
    incomplete:
      value.incomplete_pairs > 0 ||
      value.unreadable_observations > 0 ||
      (value.compared_pairs > 0 && value.compared_pairs < value.observations),
    sections: value.sections as Record<string, HarvestChange[]>,
  }
}
