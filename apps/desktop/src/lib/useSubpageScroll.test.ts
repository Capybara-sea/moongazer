// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useSubpageScroll } from "./useSubpageScroll"

/**
 * Just enough of React to run the hook with no DOM: refs kept across renders,
 * and a layout effect that runs again, after the last one's cleanup, when its
 * dependencies change or the page is shown again.
 */
const react = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  at: 0,
  deps: undefined as unknown[] | undefined,
  cleanup: undefined as (() => void) | undefined,
}))

vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  useRef(initial: unknown) {
    react.refs[react.at] ??= { current: initial }
    return react.refs[react.at++]
  },
  useLayoutEffect(effect: () => (() => void) | undefined, deps: unknown[]) {
    if (react.deps && deps.every((d, i) => Object.is(d, react.deps?.[i]))) return
    react.cleanup?.()
    react.deps = deps
    react.cleanup = effect() ?? undefined
  },
}))

/** The page's section: where it is scrolled, and the one scroll listener it may hold. */
const section = {
  scrollTop: 0,
  listener: null as (() => void) | null,
  addEventListener(_: string, listener: () => void) {
    this.listener = listener
  },
  removeEventListener() {
    this.listener = null
  },
}

/** Stands in for the page component: runs the hook with `sub` shown. */
function Page(sub: string | undefined) {
  react.at = 0
  useSubpageScroll("characters", sub)
}

/** The user scrolls the section to `top`. */
function scroll(top: number) {
  section.scrollTop = top
  section.listener?.()
}

/** Another page is shown and then this one again, as Activity does it. */
function hideAndShow(sub: string | undefined) {
  react.cleanup?.()
  react.cleanup = undefined
  react.deps = undefined
  Page(sub)
}

beforeEach(() => {
  vi.stubGlobal("document", { querySelector: () => section })
  react.refs = []
  react.deps = undefined
  react.cleanup = undefined
  section.scrollTop = 0
  section.listener = null
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("useSubpageScroll", () => {
  it("opens an entry at the top and brings the list back where it was", () => {
    Page(undefined)
    scroll(800)
    Page("a")
    expect(section.scrollTop).toBe(0)
    scroll(300)
    Page("b")
    expect(section.scrollTop).toBe(0)
    Page(undefined)
    expect(section.scrollTop).toBe(800)
  })

  it("keeps the list's place from before it was swapped out", () => {
    Page(undefined)
    scroll(800)
    Page("a")
    // The list gone, the section clamps; the listener is no longer there to note it.
    scroll(120)
    Page(undefined)
    expect(section.scrollTop).toBe(800)
  })

  it("leaves the section alone when the page is shown again", () => {
    Page(undefined)
    scroll(500)
    Page("a")
    scroll(300)
    hideAndShow("a")
    expect(section.scrollTop).toBe(300)
    Page(undefined)
    expect(section.scrollTop).toBe(500)
  })
})
