// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useLayoutEffect, useRef } from "react"
import { motionAllowed, timingOf } from "./motion"
import { useHeightGlide } from "./useHeightGlide"

const OUT_MS = 150
const IN = { duration: 240, delay: 100, fill: "backwards" } as const

/** Where an item lies in the item or panel around it, which transforms do not change. */
type Place = { x: number; y: number; width: number; parent: Element | null }

/**
 * Changes to what a panel lists: it slides to its new height as `key` changes
 * (useHeightGlide), and of its items (data-glide) the ones that stay slide to
 * their places, new ones fade up and ones gone fade out where they were. The
 * panel, and an item with others in it, must be positioned (relative). With
 * motion off they jump. Returns the panel's ref.
 */
export function useListGlide<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null)
  const last = useRef<Map<HTMLElement, Place> | null>(null)
  useHeightGlide(ref, key)
  // On every render: the places must be those right before a change, whatever made it.
  useLayoutEffect(() => {
    const panel = ref.current
    if (!panel) return
    const before = last.current
    const now = places(panel)
    last.current = now
    // A drag (useDragOrder) slides the items itself.
    if (!before || !motionAllowed() || panel.querySelector("[data-moved], [data-dragging]")) return
    for (const [el, place] of now) {
      const was = before.get(el)
      if (was) slide(el, was, place)
      // One in an item that is new too comes in with it.
      else if (!isNew(place.parent, before, now)) {
        el.animate([{ opacity: 0, transform: "translateY(6px)" }, {}], {
          ...IN,
          easing: timingOf("--mg-ease-out").easing,
        })
      }
    }
    for (const [el, place] of before) if (!now.has(el)) leave(el, place)
  })
  useLayoutEffect(() => {
    const panel = ref.current
    if (!panel) return
    const observer = new ResizeObserver(() => {
      last.current = places(panel)
    })
    observer.observe(panel)
    return () => {
      observer.disconnect()
      // Shown again later, the panel comes in as it then is.
      last.current = null
    }
  }, [])
  return ref
}

function places(panel: HTMLElement) {
  const items = [...panel.querySelectorAll<HTMLElement>("[data-glide]")]
  return new Map(
    items.map(el => [
      el,
      { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, parent: el.offsetParent },
    ]),
  )
}

function isNew(el: Element | null, before: Map<HTMLElement, Place>, now: Map<HTMLElement, Place>) {
  return el instanceof HTMLElement && now.has(el) && !before.has(el)
}

/** Slides an item to its place from where it is drawn, under way or at rest. */
function slide(el: HTMLElement, was: Place, place: Place) {
  const [dx, dy] = [was.x - place.x, was.y - place.y]
  if (dx === 0 && dy === 0) return
  const [x = 0, y = 0] = getComputedStyle(el).translate.split(" ").map(Number.parseFloat)
  el.animate([{ translate: `${dx + (x || 0)}px ${dy + y}px` }, { translate: "0px 0px" }], {
    ...timingOf("--mg-ease-resize", 450),
  })
}

/**
 * Puts an item React took out back where it was, out of the flow, to fade out. It may be a row
 * now outside its list, so it says itself that it has no marker.
 */
function leave(el: HTMLElement, { x, y, width, parent }: Place) {
  // With the item around it gone too, it fades in that one.
  if (el.isConnected || el.parentNode || !parent?.isConnected) return
  // The items in it go with it, not taken for new ones on the next change.
  for (const item of [el, ...el.querySelectorAll("[data-glide]")])
    item.removeAttribute("data-glide")
  el.inert = true
  el.style.cssText = `position:absolute;margin:0;list-style:none;left:${x}px;top:${y}px;width:${width}px`
  parent.append(el)
  const fade = el.animate([{}, { opacity: 0 }], { duration: OUT_MS, fill: "forwards" })
  const gone = () => el.remove()
  fade.addEventListener("finish", gone)
  fade.addEventListener("cancel", gone)
}
