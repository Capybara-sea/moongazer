// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useLayoutEffect, useRef } from "react"
import type { PageKey } from "@/lib/route"

/**
 * A page that shows its list (`sub` undefined) or one of its entries in the
 * same scrolling section: an entry opens at the top, and the list comes back
 * where it was left. The list's place is kept while it scrolls, since by the
 * time it is swapped out the section has already shrunk to the new content.
 * Only a change of `sub` moves the section: showing the page again after
 * another one keeps where it was.
 */
export function useSubpageScroll(page: PageKey, sub: string | undefined) {
  const shown = useRef(sub)
  const listTop = useRef(0)
  useLayoutEffect(() => {
    const section = document.querySelector<HTMLElement>(`section[data-page="${page}"]`)
    if (!section) return
    if (shown.current !== sub) {
      shown.current = sub
      section.scrollTop = sub === undefined ? listTop.current : 0
    }
    if (sub !== undefined) return
    const save = () => {
      listTop.current = section.scrollTop
    }
    section.addEventListener("scroll", save, { passive: true })
    return () => section.removeEventListener("scroll", save)
  }, [page, sub])
}
