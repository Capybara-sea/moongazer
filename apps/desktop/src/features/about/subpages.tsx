// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type ReactNode, useLayoutEffect, useRef } from "react"
import { LinkButton } from "@/components/LinkButton"
import { PageHeader } from "@/components/PageHeader"
import { text } from "@/i18n"
import { navigate } from "@/lib/route"

/** About's pages inside it, at #/about/<name>. */
export const SUBPAGES = { licenses: "licenses", changelog: "changelog", faq: "faq" } as const
export type Subpage = (typeof SUBPAGES)[keyof typeof SUBPAGES]

/**
 * The root of a page inside About, scrolled to the top when it opens: it would
 * otherwise open at About's scroll position.
 */
export function useOpenAtTop() {
  const root = useRef<HTMLDivElement>(null)
  const opened = useRef(false)
  useLayoutEffect(() => {
    // Only once: the effect runs again each time the app's page shows again,
    // which would throw away where the reader was.
    if (opened.current) return
    opened.current = true
    root.current?.scrollIntoView({ block: "start" })
  }, [])
  return root
}

/** "About › title", at the top of a page inside About. */
export function SubpageNav({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <PageHeader
      title={title}
      sub={sub}
      parent={{ label: text.about.back, onPress: () => navigate("about") }}
    />
  )
}

/** "label ›" at a card's top right, opening a page inside About. */
export function SubpageLink({ to, label }: { to: Subpage; label: string }) {
  return <LinkButton label={label} onPress={() => navigate("about", to)} />
}
