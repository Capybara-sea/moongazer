// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useCallback } from "react"
import { motionAllowed, timingOf } from "./motion"

const ID = "fit-width"

/**
 * A button that slides to its new width when its text changes, on the
 * selection's spring: the ref goes on a span.mg-fit around what the button
 * shows. The span keeps its own width, so the button's slide never sets it
 * off again; while it slides (data-fitting) the content is held to the end
 * that stays, as the button's data-fit says ("start" when the end changes,
 * "end" when the start does; centred without). Motion off, it just changes.
 */
export function useFitWidth() {
  return useCallback((inner: HTMLSpanElement | null) => {
    const target = inner?.closest("button")
    if (!inner || !target || typeof ResizeObserver === "undefined") return
    let seen = inner.offsetWidth
    let rest = target.offsetWidth
    const observer = new ResizeObserver(() => {
      const width = inner.offsetWidth
      if (width === seen) return
      seen = width
      const running = target.getAnimations().find(animation => animation.id === ID)
      const from = running ? target.getBoundingClientRect().width : rest
      running?.cancel()
      delete target.dataset.fitting
      rest = target.offsetWidth
      if (Math.abs(rest - from) < 1 || !motionAllowed()) return
      const animation = target.animate([{ width: `${from}px` }, { width: `${rest}px` }], {
        ...timingOf("--mg-spring-selection", 500),
        id: ID,
      })
      target.dataset.fitting = ""
      animation.addEventListener("finish", () => {
        if (!target.getAnimations().some(a => a.id === ID)) delete target.dataset.fitting
      })
    })
    observer.observe(inner)
    return () => observer.disconnect()
  }, [])
}
