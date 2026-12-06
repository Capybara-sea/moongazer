// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMenuHighlight } from "@/lib/useMenuHighlight"

/**
 * The highlight under a menu's or select list's rows: the first child of every
 * popover with class pop--menu, before the menu.
 */
export function MenuHighlight() {
  const ref = useMenuHighlight()
  return <span ref={ref} aria-hidden className="pop-hl" />
}
