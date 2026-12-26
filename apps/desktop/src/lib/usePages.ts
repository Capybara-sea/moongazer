// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useState } from "react"

/**
 * `size` items a page. Back to the first page when a value in `resetOn` (the
 * filters, the account, the snapshot chosen) changes; when only the list
 * does, as each batch auto sync reads makes it anew, the page stays, or goes
 * to the last one left.
 */
export function usePages<T>(items: readonly T[], size: number, resetOn: readonly unknown[]) {
  const key = JSON.stringify(resetOn)
  const [state, setState] = useState({ key, page: 0 })
  const pages = Math.max(1, Math.ceil(items.length / size))
  const page = state.key === key ? Math.min(state.page, pages - 1) : 0
  // Put right while rendering, not in an effect, so a new filter never shows an old page.
  if (state.key !== key || state.page !== page) setState({ key, page })
  return {
    page,
    pages,
    visible: items.slice(page * size, (page + 1) * size),
    setPage: (next: number) => setState({ key, page: Math.max(0, Math.min(next, pages - 1)) }),
  }
}
