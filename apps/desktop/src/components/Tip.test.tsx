// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useTip } from "./Tip"

type Mount = { slots: unknown[]; at: number; render: () => void }

/**
 * Just enough of React's hooks to run useTip with no DOM: each mount keeps
 * its own state, and setting it to a new value renders the mount again at
 * once (the same value does not, as in React). Effects do not run.
 */
const hooks = vi.hoisted(() => ({ current: undefined as Mount | undefined }))

vi.mock("react", async original => {
  const slot = (make: () => unknown) => {
    const mount = hooks.current
    if (!mount) throw new Error("a hook outside a mount")
    const at = mount.at++
    if (!(at in mount.slots)) mount.slots[at] = make()
    return { mount, at }
  }
  return {
    ...(await original<typeof import("react")>()),
    useState(initial: unknown) {
      const { mount, at } = slot(() => initial)
      const set = (value: unknown) => {
        if (Object.is(mount.slots[at], value)) return
        mount.slots[at] = value
        mount.render()
      }
      return [mount.slots[at], set]
    },
    useRef(initial: unknown) {
      const { mount, at } = slot(() => ({ current: initial }))
      return mount.slots[at]
    },
    useEffect() {},
  }
})

/** An element in a tree; closest("[data-tip]") finds it when it has a tip. */
class Box {
  readonly parentElement: Box | null
  readonly tipped: boolean
  constructor(parentElement: Box | null, tipped: boolean) {
    this.parentElement = parentElement
    this.tipped = tipped
  }
  closest(selector: string): Box | null {
    expect(selector).toBe("[data-tip]")
    return this.tipped ? this : (this.parentElement?.closest(selector) ?? null)
  }
}

type Probe = Mount & { content: ReactNode; tip: ReturnType<typeof useTip> }

type Handlers = {
  ref: { current: unknown }
  onPointerEnter: (event: { pointerType: string; clientX: number; clientY: number }) => void
  onPointerLeave: () => void
  onPointerDown: () => void
  onFocus: (event: { target: { matches: (selector: string) => boolean } }) => void
}

const MOUSE = { pointerType: "mouse", clientX: 40, clientY: 60 }
const KEYBOARD = { target: { matches: (selector: string) => selector === ":focus-visible" } }

/** What the probe shows: nothing, the bubble, or the bubble on its way out. */
function bubbleOf(probe: Probe) {
  const bubble = probe.tip.bubble as { props: { leaving: boolean } } | null
  return bubble === null ? "none" : bubble.props.leaving ? "leaving" : "open"
}

/** Whether the shown bubble sits by the pointer, as against by the element. */
function follows(probe: Probe) {
  return (probe.tip.bubble as { props: { follow: boolean } }).props.follow
}

/** Stands in for a component: runs useTip and keeps what it returns. */
function Probed(probe: Probe) {
  const before = hooks.current
  hooks.current = probe
  probe.at = 0
  probe.tip = useTip(probe.content)
  hooks.current = before
}

/** useTip in a component, rendered again whenever its state changes. */
function mount(content: ReactNode) {
  const probe: Probe = {
    slots: [],
    at: 0,
    render: () => Probed(probe),
    content,
    tip: { props: {}, bubble: null },
  }
  probe.render()
  return probe
}

/** Puts the probe's props on `box`, as a component spreads them, and hands out the handlers. */
function spread(probe: Probe, box: Box) {
  const handlers = probe.tip.props as unknown as Handlers
  handlers.ref.current = box
  return handlers
}

let reduced = false
let clock = Date.UTC(2026, 0, 1)

beforeEach(() => {
  vi.useFakeTimers()
  // Each test starts long after the last tip of the one before closed.
  clock += 60_000
  vi.setSystemTime(clock)
  reduced = false
  vi.stubGlobal("window", globalThis)
  vi.stubGlobal("document", { documentElement: { dataset: {} } })
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("useTip", () => {
  it("gives no props and no bubble without content", () => {
    for (const content of [undefined, null, false, ""]) {
      expect(mount(content).tip).toEqual({ props: {}, bubble: null })
    }
  })

  it("opens after the pointer rests, and closes when it leaves or presses", () => {
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(399)
    expect(bubbleOf(probe)).toBe("none")
    vi.advanceTimersByTime(1)
    expect(bubbleOf(probe)).toBe("open")
    // It shrinks away, and goes once that is done.
    on.onPointerLeave()
    expect(bubbleOf(probe)).toBe("leaving")
    vi.advanceTimersByTime(449)
    expect(bubbleOf(probe)).toBe("leaving")
    vi.advanceTimersByTime(1)
    expect(bubbleOf(probe)).toBe("none")

    vi.advanceTimersByTime(1000)
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    expect(bubbleOf(probe)).toBe("open")
    on.onPointerDown()
    expect(bubbleOf(probe)).toBe("leaving")

    // Left before the delay, it never opens.
    vi.advanceTimersByTime(1000)
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(200)
    on.onPointerLeave()
    vi.advanceTimersByTime(400)
    expect(bubbleOf(probe)).toBe("none")
  })

  it("still goes when it is closed again on its way out", () => {
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    on.onPointerDown()
    on.onPointerLeave()
    expect(bubbleOf(probe)).toBe("leaving")
    vi.advanceTimersByTime(450)
    expect(bubbleOf(probe)).toBe("none")
  })

  it("opens the next tip at once while one is open or just closed", () => {
    const first = mount("First")
    const second = mount("Second")
    const a = spread(first, new Box(null, false))
    const b = spread(second, new Box(null, false))
    a.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    a.onPointerLeave()
    vi.advanceTimersByTime(299)
    b.onPointerEnter(MOUSE)
    expect(bubbleOf(second)).toBe("open")
    expect(bubbleOf(first)).toBe("leaving")

    // Back on the first while it leaves: shown again, and it stays.
    b.onPointerLeave()
    a.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(450)
    expect(bubbleOf(first)).toBe("open")
    a.onPointerLeave()

    // Once cold, the wait is back.
    vi.advanceTimersByTime(750)
    b.onPointerEnter(MOUSE)
    expect(bubbleOf(second)).toBe("none")
    vi.advanceTimersByTime(400)
    expect(bubbleOf(second)).toBe("open")
    b.onPointerLeave()
  })

  it("opens at once on keyboard focus", () => {
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onFocus(KEYBOARD)
    expect(bubbleOf(probe)).toBe("open")
    on.onPointerDown()
  })

  it("sits by the pointer when the pointer opens it, and by the element on focus", () => {
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    expect(follows(probe)).toBe(true)
    on.onPointerLeave()
    vi.advanceTimersByTime(1000)
    on.onFocus(KEYBOARD)
    expect(follows(probe)).toBe(false)
    on.onPointerDown()
  })

  it("moves to the pointer, or back to the element, when the other opens it again while open", () => {
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onFocus(KEYBOARD)
    expect(follows(probe)).toBe(false)
    on.onPointerEnter(MOUSE)
    expect(bubbleOf(probe)).toBe("open")
    expect(follows(probe)).toBe(true)
    on.onFocus(KEYBOARD)
    expect(follows(probe)).toBe(false)
    on.onPointerDown()
  })

  it("goes at once with motion off", () => {
    reduced = true
    const probe = mount("Name")
    const on = spread(probe, new Box(null, false))
    on.onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    on.onPointerLeave()
    expect(bubbleOf(probe)).toBe("none")
  })

  it("opens only the outer of two tips under the pointer", () => {
    const outerBox = new Box(new Box(null, false), true)
    const outer = mount("Outer")
    const inner = mount("Inner")
    spread(outer, outerBox).onPointerEnter(MOUSE)
    spread(inner, new Box(outerBox, true)).onPointerEnter(MOUSE)
    vi.advanceTimersByTime(400)
    expect(bubbleOf(outer)).toBe("open")
    expect(bubbleOf(inner)).toBe("none")
    spread(outer, outerBox).onPointerLeave()
  })
})
