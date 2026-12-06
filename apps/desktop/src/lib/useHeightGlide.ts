// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { type RefObject, useLayoutEffect, useRef } from "react"
import { motionAllowed, timingOf } from "./motion"

const ID = "height-glide"

/**
 * Slides an element from its height before `key` changed to its height after
 * (450 ms, ease.resize), clipping its content meanwhile (data-gliding). A
 * change on the way turns back from where it is; with motion off it jumps.
 */
export function useHeightGlide(ref: RefObject<HTMLElement | null>, key: unknown) {
  // The height last seen at rest, read before paint on a change of key.
  const last = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === "undefined") return
    last.current = el.offsetHeight
    const observer = new ResizeObserver(() => {
      if (!glide(el)) last.current = el.offsetHeight
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  // biome-ignore lint/correctness/useExhaustiveDependencies: key stands for the content, which is read from the DOM
  useLayoutEffect(() => {
    const el = ref.current
    const before = last.current
    if (!el || before === null || typeof el.animate !== "function") return
    const running = glide(el)
    const from = running ? el.getBoundingClientRect().height : before
    running?.cancel()
    const to = el.offsetHeight
    last.current = to
    if (Math.abs(to - from) < 1 || !motionAllowed()) return
    // A flex item's grow and basis would outweigh its height.
    const still = { flexGrow: 0, flexShrink: 0, flexBasis: "auto" }
    const frames = [
      { ...still, height: `${from}px` },
      { ...still, height: `${to}px` },
    ]
    const animation = el.animate(frames, { ...timingOf("--mg-ease-resize", 450), id: ID })
    el.dataset.gliding = ""
    const done = () => {
      if (glide(el)) return
      delete el.dataset.gliding
      last.current = el.offsetHeight
    }
    animation.addEventListener("finish", done)
    animation.addEventListener("cancel", done)
  }, [key])
}

function glide(el: HTMLElement) {
  return el
    .getAnimations()
    .find(animation => animation.id === ID && animation.playState !== "finished")
}
