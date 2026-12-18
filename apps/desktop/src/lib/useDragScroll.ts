// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type PointerEvent, useRef, useState } from "react"

/** How far the mouse moves before a press turns into a drag, so a plain click stays a click. */
const THRESHOLD = 4

type Drag = { id: number; x: number; y: number; left: number; top: number; moved: boolean }

/**
 * Scrolling an element by dragging it with the left mouse button, both ways.
 * Spread `handlers` on the scrolling element; `dragging` is true while it moves.
 */
export function useDragScroll<T extends HTMLElement>() {
  const drag = useRef<Drag | null>(null)
  const [dragging, setDragging] = useState(false)
  const end = (e: PointerEvent<T>) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(d.id)) e.currentTarget.releasePointerCapture(d.id)
    setDragging(false)
  }
  const handlers = {
    onPointerDown(e: PointerEvent<T>) {
      if (e.button !== 0 || e.pointerType !== "mouse") return
      const el = e.currentTarget
      drag.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: el.scrollLeft,
        top: el.scrollTop,
        moved: false,
      }
    },
    onPointerMove(e: PointerEvent<T>) {
      const d = drag.current
      if (!d) return
      // No button held: it was released where this element did not hear it, such as outside it
      // before the drag was captured. The drag ends here.
      if (e.buttons === 0) {
        end(e)
        return
      }
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (!d.moved) {
        if (Math.hypot(dx, dy) < THRESHOLD) return
        d.moved = true
        e.currentTarget.setPointerCapture(d.id)
        setDragging(true)
      }
      e.currentTarget.scrollLeft = d.left - dx
      e.currentTarget.scrollTop = d.top - dy
    },
    onPointerUp: end,
    onPointerCancel: end,
  }
  return { handlers, dragging }
}
