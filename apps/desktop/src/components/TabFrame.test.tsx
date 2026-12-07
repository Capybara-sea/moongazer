// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { tabIds } from "./Segmented"
import { keptWith, mountedPanels, TabFrame } from "./TabFrame"

const ORDER = ["a", "b", "c"] as const

describe("TabFrame", () => {
  it("shows the picked tab's panel, named by its tab", () => {
    const html = renderToStaticMarkup(
      <TabFrame value="b" order={ORDER} idBase="v" render={v => `panel ${v}`} />,
    )
    const { tab, panel } = tabIds("v", "b")
    expect(html).toContain(`role="tabpanel" id="${panel}" aria-labelledby="${tab}"`)
    expect(html).toContain("panel b")
    expect(html).not.toContain("panel a")
    expect(html).not.toContain("hidden")
  })

  it("is no tab panel without an idBase", () => {
    const html = renderToStaticMarkup(<TabFrame value="a" order={ORDER} render={v => v} />)
    expect(html).not.toContain("tabpanel")
    expect(html).toContain("data-tab-panel")
  })

  it("keeps the panels it is told to once shown, after the others are", () => {
    // c shown, then a: c stays mounted (hidden), b, never kept, does not.
    const kept = keptWith([], ["c"], "c")
    expect(kept).toEqual(["c"])
    expect(keptWith(kept, ["c"], "a")).toBe(kept)
    expect(mountedPanels(ORDER, "a", kept)).toEqual(["a", "c"])
    expect(mountedPanels(ORDER, "a", keptWith([], [], "c"))).toEqual(["a"])
  })
})
