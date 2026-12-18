// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { edgeSpeed, type Point } from "@/lib/dragGeometry"
import { scrollParent } from "@/lib/useDragOrder"

/** A character let go over the board: the tier's row, null for the pool, and the face under it. */
export type BoardDrop = { key: string; tier: number | null; over: string | null }

type Place = Omit<BoardDrop, "key">

type Press = {
  pointer: number
  key: string
  start: Point
  at: Point
  live: boolean
  scroller: HTMLElement | null
}

const START_PX = 5
/** The data-tier of the pool's row. */
export const POOL = "pool"

/**
 * Dragging a character's face from one row of the board to another. A press becomes a drag
 * once it moves a few pixels. A copy of the face, the element given to `ghost`, follows the
 * pointer; the rows are found under it by their data-tier and the faces by their data-face, and
 * the page scrolls while the pointer is near its top or bottom. Escape puts the face back.
 */
export function useBoardDrag(onDrop: (drop: BoardDrop) => void) {
  const latest = useRef(onDrop)
  useLayoutEffect(() => {
    latest.current = onDrop
  })
  const ghost = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<string | null>(null)
  /** The row the face held is over: a tier, null for the pool, undefined for none. */
  const [target, setTarget] = useState<number | null | undefined>(undefined)
  const [drag] = useState(() => {
    let press: Press | null = null
    let frame = 0
    let place: Place | null = null

    function down(e: ReactPointerEvent<HTMLElement>, key: string) {
      if (press || e.button !== 0 || !e.isPrimary) return
      const at = { x: e.clientX, y: e.clientY }
      press = {
        pointer: e.pointerId,
        key,
        start: at,
        at,
        live: false,
        scroller: scrollParent(e.currentTarget),
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
      window.addEventListener("pointercancel", cancel)
      window.addEventListener("keydown", putBack, { capture: true })
    }

    function move(e: PointerEvent) {
      const p = press
      if (!p || e.pointerId !== p.pointer) return
      // The button came up where no event told of it: the face goes back.
      if (e.buttons === 0) {
        end()
        window.removeEventListener("click", swallow, { capture: true })
        return
      }
      p.at = { x: e.clientX, y: e.clientY }
      if (p.live || Math.hypot(p.at.x - p.start.x, p.at.y - p.start.y) < START_PX) return
      p.live = true
      setHeld(p.key)
      window.addEventListener("click", swallow, { capture: true })
      loop()
    }

    /** Every frame of a drag: the page may scroll under a pointer that stays still. */
    function loop() {
      frame = requestAnimationFrame(() => {
        if (!press?.live) return
        tick(press)
        loop()
      })
    }

    function tick(p: Press) {
      if (ghost.current) ghost.current.style.translate = `${p.at.x}px ${p.at.y}px`
      if (p.scroller) {
        const { top, bottom } = p.scroller.getBoundingClientRect()
        const speed = edgeSpeed(p.at.y, top, bottom)
        if (speed !== 0) p.scroller.scrollTop += speed
      }
      const under = document.elementFromPoint(p.at.x, p.at.y)
      const row = under?.closest<HTMLElement>("[data-tier]")?.dataset.tier
      const over = under?.closest<HTMLElement>("[data-face]")?.dataset.face ?? null
      place = row === undefined ? null : { tier: row === POOL ? null : Number(row), over }
      setTarget(place ? place.tier : undefined)
    }

    function up(e: PointerEvent) {
      const p = press
      if (!p || e.pointerId !== p.pointer) return
      if (p.live) tick(p)
      const to = place
      end()
      if (!p.live) return
      // The click this release makes comes in the same task; later ones go through.
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }))
      if (to) latest.current({ key: p.key, ...to })
    }

    function cancel(e: PointerEvent) {
      if (e.pointerId !== press?.pointer) return
      end()
      window.removeEventListener("click", swallow, { capture: true })
    }

    function putBack(e: KeyboardEvent) {
      if (e.key !== "Escape" || !press?.live) return
      e.preventDefault()
      e.stopPropagation()
      end()
      // The button is still down: the click its release makes is swallowed, then let through.
      window.addEventListener(
        "pointerup",
        () => setTimeout(() => window.removeEventListener("click", swallow, { capture: true })),
        { once: true },
      )
    }

    function end() {
      press = null
      place = null
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("keydown", putBack, { capture: true })
      setHeld(null)
      setTarget(undefined)
    }

    return {
      /** What a face's element takes to be dragged. */
      face: (key: string) => ({
        "data-face": key,
        onPointerDown: (e: ReactPointerEvent<HTMLElement>) => down(e, key),
        // The picture inside would otherwise start the browser's own drag.
        onDragStart: (e: DragEvent) => e.preventDefault(),
      }),
      dispose() {
        end()
        window.removeEventListener("click", swallow, { capture: true })
      },
    }
  })
  useEffect(() => {
    return () => drag.dispose()
  }, [drag])
  return { held, target, ghost, face: drag.face }
}

/** Stops the click that ends a drag from also pressing what it was let go over. */
function swallow(e: MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
}
