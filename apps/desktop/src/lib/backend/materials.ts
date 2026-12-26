// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { call, isNullableString, isNumber, isRecord, protocolError } from "@/lib/backend/shared"

/** The counts of the asked items in one kept export, in the order asked. */
export type MaterialCounts = { id: number; takenAt: number; counts: number[] }

/** The account's followed items as saved, unparsed; null before the first save. */
export async function getPinnedMaterials(uid: number): Promise<string | null> {
  const value = await call("pinned_materials", { uid })
  if (isNullableString(value)) return value
  throw protocolError("pinned materials")
}

export async function savePinnedMaterials(uid: number, keys: readonly string[]) {
  await call("save_pinned_materials", { uid, data: JSON.stringify(keys) })
}

function isCounts(value: unknown, length: number): value is MaterialCounts {
  return (
    isRecord(value) &&
    isNumber(value.id) &&
    isNumber(value.takenAt) &&
    Array.isArray(value.counts) &&
    value.counts.length === length &&
    value.counts.every(isNumber)
  )
}

/**
 * The counts of `keys` in the kept exports of the snapshots `ids`, oldest
 * first; exports without materials are left out.
 */
export async function getMaterialHistory(
  ids: readonly number[],
  keys: readonly string[],
): Promise<MaterialCounts[]> {
  const value = await call("material_history", { ids, keys })
  if (Array.isArray(value) && value.every(row => isCounts(row, keys.length))) return value
  throw protocolError("material history")
}
