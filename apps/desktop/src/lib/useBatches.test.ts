// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useBatches } from "./useBatches"

type Mount = {
  slots: unknown[]
  at: number
  again: boolean
  effects: (() => void)[]
  render: () => void
}

/**
 * Just enough of React's hooks to run useBatches with no DOM: each mount
 * keeps its own state, and setting it renders the mount again. The effects
 * of the last render are kept for the test to run.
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
        mount.slots[at] = value
        // Set while rendering, as in React the render runs again once it ends.
        if (hooks.current === mount) mount.again = true
        else mount.render()
      }
      return [mount.slots[at], set]
    },
    useRef(initial: unknown) {
      const { mount, at } = slot(() => ({ current: initial }))
      return mount.slots[at]
    },
    useEffect(effect: () => void) {
      hooks.current?.effects.push(effect)
    },
  }
})

type Report = (entries: { isIntersecting: boolean }[]) => void

/** What each observer made since the last scroll reports to. */
let observers: Report[] = []

class Observer {
  constructor(report: Report) {
    observers.push(report)
  }
  observe() {}
  disconnect() {}
}

/** A sentinel with nothing around it that scrolls. */
const SENTINEL = { parentElement: null, closest: () => null }

type Probe = Mount & {
  items: number[]
  resetOn: unknown[]
  batches: ReturnType<typeof useBatches<number>>
}

/** Stands in for a component: runs useBatches and keeps what it returns. */
function Probed(probe: Probe) {
  const before = hooks.current
  hooks.current = probe
  probe.at = 0
  probe.effects = []
  probe.batches = useBatches(probe.items, probe.resetOn)
  hooks.current = before
}

function mount(items: number[], resetOn: unknown[]) {
  const probe: Probe = {
    slots: [],
    at: 0,
    again: false,
    effects: [],
    render: () => {
      do {
        probe.again = false
        Probed(probe)
      } while (probe.again)
    },
    items,
    resetOn,
    batches: { visible: [], more: false, sentinel: { current: null } },
  }
  probe.render()
  return probe
}

/** Renders the probe again with a new list, as a new batch of data does, and filters. */
function rerender(probe: Probe, items: number[], resetOn: unknown[]) {
  probe.items = items
  probe.resetOn = resetOn
  probe.render()
}

/** Draws the sentinel and brings it within range, as scrolling to the end does. */
function scrollToEnd(probe: Probe) {
  probe.batches.sentinel.current = SENTINEL as unknown as HTMLDivElement
  observers = []
  for (const effect of probe.effects) effect()
  expect(observers).toHaveLength(1)
  observers[0]?.([{ isIntersecting: true }])
}

const numbers = (count: number) => Array.from({ length: count }, (_, i) => i)

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", Observer)
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("useBatches", () => {
  it("draws 60 more each time the end comes within range", () => {
    const probe = mount(numbers(200), [1, "all"])
    expect(probe.batches.visible).toHaveLength(60)
    scrollToEnd(probe)
    expect(probe.batches.visible).toHaveLength(120)
    expect(probe.batches.more).toBe(true)
  })

  it("keeps what is drawn when only the list is new", () => {
    const probe = mount(numbers(200), [1, "all"])
    scrollToEnd(probe)
    rerender(probe, numbers(201), [1, "all"])
    expect(probe.batches.visible).toHaveLength(120)
    rerender(probe, numbers(90), [1, "all"])
    expect(probe.batches.visible).toHaveLength(90)
    expect(probe.batches.more).toBe(false)
  })

  it("draws only the first 60 again when a filter or the account changes", () => {
    const list = numbers(200)
    const probe = mount(list, [1, "all"])
    scrollToEnd(probe)
    rerender(probe, list, [1, "done"])
    expect(probe.batches.visible).toHaveLength(60)

    scrollToEnd(probe)
    rerender(probe, numbers(200), [2, "done"])
    expect(probe.batches.visible).toHaveLength(60)
  })
})
