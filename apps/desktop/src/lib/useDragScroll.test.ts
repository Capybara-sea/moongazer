// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { PointerEvent } from "react"
import { describe, expect, it, vi } from "vitest"
import { useDragScroll } from "./useDragScroll"

// One mount: a ref and a state that are plain values.
vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => [initial, () => {}],
}))

/** The element that scrolls, and whether it holds the pointer. */
function scroller() {
  return {
    scrollLeft: 100,
    scrollTop: 0,
    captured: false,
    setPointerCapture() {
      this.captured = true
    },
    hasPointerCapture() {
      return this.captured
    },
    releasePointerCapture() {
      this.captured = false
    },
  }
}

type Scroller = ReturnType<typeof scroller>

function pointer(el: Scroller, clientX: number, buttons: number) {
  return {
    currentTarget: el,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    buttons,
    clientX,
    clientY: 0,
  } as unknown as PointerEvent<HTMLElement>
}

describe("useDragScroll", () => {
  it("scrolls while the button is held", () => {
    const { handlers } = useDragScroll<HTMLElement>()
    const el = scroller()
    handlers.onPointerDown(pointer(el, 50, 1))
    handlers.onPointerMove(pointer(el, 30, 1))
    expect(el.scrollLeft).toBe(120)
    expect(el.captured).toBe(true)
  })

  it("stops following a pointer whose button was released unheard", () => {
    const { handlers } = useDragScroll<HTMLElement>()
    const el = scroller()
    handlers.onPointerDown(pointer(el, 50, 1))
    handlers.onPointerMove(pointer(el, 30, 1))
    handlers.onPointerMove(pointer(el, 0, 0))
    expect(el.scrollLeft).toBe(120)
    expect(el.captured).toBe(false)
    handlers.onPointerMove(pointer(el, 80, 1))
    expect(el.scrollLeft).toBe(120)
  })
})
