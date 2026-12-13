// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { lang } from "@/i18n"

/** A list's order by one of its columns, or null for its own order. */
export type Sort<K extends string> = { key: K; desc: boolean } | null

/** What a column sorts by; rows without a value go last either way. */
export type SortValues<T, K extends string> = Record<K, (row: T) => number | string | undefined>

const collator = new Intl.Collator(lang === "zh" ? "zh-Hans-CN" : "en", { numeric: true })

/** The rows in the sort's order, ties in their own order; a new array only when sorted. */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  sort: Sort<K>,
  values: SortValues<T, K>,
): readonly T[] {
  if (!sort) return rows
  const of = values[sort.key]
  const sign = sort.desc ? -1 : 1
  return [...rows].sort((a, b) => {
    const [x, y] = [of(a), of(b)]
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? 1 : -1
    const order =
      typeof x === "string" || typeof y === "string"
        ? collator.compare(String(x), String(y))
        : x - y
    return order * sign
  })
}

/** The sort after a column's header is pressed: its first way, the other way, then none. */
export function nextSort<K extends string>(sort: Sort<K>, key: K, firstDesc: boolean): Sort<K> {
  if (sort?.key !== key) return { key, desc: firstDesc }
  return sort.desc === firstDesc ? { key, desc: !firstDesc } : null
}
