// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useLayoutEffect, useRef, useState } from "react"

export type SelectionBox = { x: number; width: number }

type Item = Pick<HTMLElement, "offsetLeft" | "offsetWidth">

/**
 * Where the selection goes: over the picked item, from its group's left edge.
 * Null while the group is hidden (a page kept by <Activity>), which measures 0.
 */
export function selectionBox(items: readonly Item[], picked: number): SelectionBox | null {
  const item = items[picked]
  if (!item || item.offsetWidth === 0) return null
  return { x: item.offsetLeft, width: item.offsetWidth }
}

/**
 * The box of a group's picked item (the elements marked data-item, in order),
 * measured before paint and again when an item changes size: a font that
 * loads, a selected label turned semibold, the window, a hidden page shown
 * again. Kept while the group is hidden; none when nothing is picked. The group
 * must be the items' offset parent.
 */
export function useSelectionBox<T extends HTMLElement>(picked: number, itemsKey: string) {
  const group = useRef<T>(null)
  const [box, setBox] = useState<SelectionBox | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: itemsKey stands for the items, which are read from the DOM
  useLayoutEffect(() => {
    const node = group.current
    if (!node) return
    const items = Array.from(node.querySelectorAll<HTMLElement>("[data-item]"))
    const measure = () => {
      if (picked < 0) return setBox(null)
      const next = selectionBox(items, picked)
      if (next) setBox(old => (old?.x === next.x && old.width === next.width ? old : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    for (const item of items) observer.observe(item)
    return () => observer.disconnect()
  }, [picked, itemsKey])
  return { group, box }
}
