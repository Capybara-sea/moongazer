// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it, vi } from "vitest"
import { pageItems, usePages } from "./usePages"

type Mount = { slots: unknown[]; at: number; again: boolean; render: () => void }

/**
 * Just enough of React's useState to run usePages with no DOM: each mount
 * keeps its own state, and setting it renders the mount again.
 */
const hooks = vi.hoisted(() => ({ current: undefined as Mount | undefined }))

vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  useState(initial: unknown) {
    const mount = hooks.current
    if (!mount) throw new Error("a hook outside a mount")
    const at = mount.at++
    if (!(at in mount.slots)) mount.slots[at] = initial
    const set = (value: unknown) => {
      mount.slots[at] = value
      // Set while rendering, as in React the render runs again once it ends.
      if (hooks.current === mount) mount.again = true
      else mount.render()
    }
    return [mount.slots[at], set]
  },
}))

type Probe = Mount & {
  items: number[]
  resetOn: unknown[]
  paged: ReturnType<typeof usePages<number>>
}

/** Stands in for a component: runs usePages, 10 a page, and keeps what it returns. */
function Probed(probe: Probe) {
  const before = hooks.current
  hooks.current = probe
  probe.at = 0
  probe.paged = usePages(probe.items, 10, probe.resetOn)
  hooks.current = before
}

function mount(items: number[], resetOn: unknown[]) {
  const probe: Probe = {
    slots: [],
    at: 0,
    again: false,
    render: () => {
      do {
        probe.again = false
        Probed(probe)
      } while (probe.again)
    },
    items,
    resetOn,
    paged: { page: 0, pages: 0, visible: [], setPage: () => {} },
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

const numbers = (count: number) => Array.from({ length: count }, (_, i) => i)

describe("pageItems", () => {
  it("shows every page when there are few", () => {
    expect(pageItems(0, 1)).toEqual([0])
    expect(pageItems(2, 5)).toEqual([0, 1, 2, 3, 4])
  })

  it("keeps the ends and the current page's neighbours, with gaps between", () => {
    expect(pageItems(0, 35)).toEqual([0, 1, "gap", 34])
    expect(pageItems(10, 35)).toEqual([0, "gap", 9, 10, 11, "gap", 34])
    expect(pageItems(34, 35)).toEqual([0, "gap", 33, 34])
  })

  it("shows a page rather than a gap standing for it alone", () => {
    expect(pageItems(3, 35)).toEqual([0, 1, 2, 3, 4, "gap", 34])
    expect(pageItems(31, 35)).toEqual([0, "gap", 30, 31, 32, 33, 34])
  })
})

describe("usePages", () => {
  it("stays on the page when only the list is new", () => {
    const probe = mount(numbers(50), [1, "all"])
    probe.paged.setPage(3)
    rerender(probe, numbers(52), [1, "all"])
    expect(probe.paged.page).toBe(3)
    expect(probe.paged.pages).toBe(6)
    expect(probe.paged.visible[0]).toBe(30)
  })

  it("goes to the last page left when the list is shorter, and stays there", () => {
    const probe = mount(numbers(50), [1, "all"])
    probe.paged.setPage(4)
    rerender(probe, numbers(25), [1, "all"])
    expect(probe.paged.page).toBe(2)
    expect(probe.paged.visible).toEqual([20, 21, 22, 23, 24])
    // Longer again, it does not jump back to the page left before.
    rerender(probe, numbers(50), [1, "all"])
    expect(probe.paged.page).toBe(2)
  })

  it("goes back to the first page when a filter or the account changes", () => {
    const list = numbers(50)
    const probe = mount(list, [1, "all"])
    probe.paged.setPage(3)
    rerender(probe, list, [1, "flower"])
    expect(probe.paged.page).toBe(0)
    expect(probe.paged.visible[0]).toBe(0)

    probe.paged.setPage(2)
    rerender(probe, numbers(50), [2, "flower"])
    expect(probe.paged.page).toBe(0)
  })
})
