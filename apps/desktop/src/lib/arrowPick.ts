// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { KeyboardEvent } from "react"

const STEPS: Record<string, (at: number, last: number) => number> = {
  ArrowRight: (at, last) => (at >= last ? 0 : at + 1),
  ArrowDown: (at, last) => (at >= last ? 0 : at + 1),
  ArrowLeft: (at, last) => (at <= 0 ? last : at - 1),
  ArrowUp: (at, last) => (at <= 0 ? last : at - 1),
  Home: () => 0,
  End: (_, last) => last,
}

/**
 * Keys for an item of a radio group or tab list, whose items are its enabled
 * buttons marked data-item: the arrows (round the ends), Home and End focus
 * another item and pick it by clicking it. Give only the picked item
 * tabIndex 0, so that the group is one stop in the tab order.
 */
export function arrowPick(event: KeyboardEvent<HTMLButtonElement>) {
  const step = STEPS[event.key]
  const group = event.currentTarget.closest('[role="radiogroup"], [role="tablist"]')
  if (!step || !group) return
  const items = Array.from(
    group.querySelectorAll<HTMLButtonElement>("button[data-item]:not(:disabled)"),
  )
  const at = items.indexOf(event.currentTarget)
  if (at < 0) return
  event.preventDefault()
  const next = items[step(at, items.length - 1)]
  next?.focus()
  next?.click()
}
