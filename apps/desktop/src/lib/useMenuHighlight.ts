// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useRef } from "react"
import { motionAllowed } from "./motion"

const ROW = '[role^="menuitem"], [role="option"], .pop-row'
const ROW_OFF = '[aria-disabled="true"], :disabled'
/** The highlight's fade out (heroui-overrides.css). */
const LEAVE_MS = 200

/** How far down `row` is from the top of `box`, its positioned ancestor, in layout pixels. */
function topIn(row: HTMLElement, box: HTMLElement) {
  let y = 0
  let at: HTMLElement | null = row
  while (at && at !== box) {
    y += at.offsetTop
    at = at.offsetParent instanceof HTMLElement ? at.offsetParent : null
  }
  return y
}

/**
 * The highlight that slides under the row the pointer is on, or the row with
 * keyboard focus, of a menu or select list in a popover. Put the ref on a span
 * with class pop-hl beside the menu, mounted with it (components/MenuHighlight):
 * React Aria's collections take no other children. It fades out when the
 * pointer leaves and no row has keyboard focus.
 */
export function useMenuHighlight() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const hl = ref.current
    const box = hl?.parentElement
    if (!hl || !box) return
    let timer: number | undefined
    let frame = 0
    let under: HTMLElement | null = null
    const rowOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>(ROW) : null
    const show = (row: HTMLElement) => {
      if (!box.contains(row) || row.matches(ROW_OFF)) return
      clearTimeout(timer)
      under = row
      // Layout offsets: the popover is still scaled while it grows in.
      hl.style.translate = `0 ${topIn(row, box)}px`
      hl.style.height = `${row.offsetHeight}px`
      hl.removeAttribute("data-leaving")
      hl.setAttribute("data-on", "")
    }
    const off = () => {
      under = null
      hl.removeAttribute("data-on")
      hl.removeAttribute("data-leaving")
    }
    const onOver = (event: PointerEvent) => {
      const row = rowOf(event.target)
      if (row) show(row)
    }
    // Hovering focuses a row too, so only keyboard focus counts here: React Aria marks it
    // data-focus-visible once it has rendered; our own rows go by :focus-visible.
    const keyed = (row: HTMLElement | null) =>
      row?.hasAttribute("data-rac")
        ? row.getAttribute("data-focus-visible") === "true"
        : (row?.matches(":focus-visible") ?? false)
    const onFocus = (event: FocusEvent) => {
      const row = rowOf(event.target)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (row && keyed(row) && row === document.activeElement) show(row)
      })
    }
    const onLeave = () => {
      const focused = rowOf(document.activeElement)
      if (focused && keyed(focused)) return show(focused)
      if (!hl.hasAttribute("data-on") || hl.hasAttribute("data-leaving")) return
      if (!motionAllowed()) return off()
      hl.setAttribute("data-leaving", "")
      timer = window.setTimeout(off, LEAVE_MS)
    }
    // Rows added or removed while it is open, as new snapshots come in, move the rest.
    const moved = new MutationObserver(() => {
      if (!under || hl.hasAttribute("data-leaving")) return
      if (box.contains(under)) show(under)
      else off()
    })
    moved.observe(box, { childList: true, subtree: true })
    box.addEventListener("pointerover", onOver)
    box.addEventListener("focusin", onFocus)
    box.addEventListener("pointerleave", onLeave)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      moved.disconnect()
      box.removeEventListener("pointerover", onOver)
      box.removeEventListener("focusin", onFocus)
      box.removeEventListener("pointerleave", onLeave)
    }
  }, [])
  return ref
}
