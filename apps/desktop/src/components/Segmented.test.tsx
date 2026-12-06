// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { Segmented, tabIds } from "./Segmented"

const options = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
] as const

describe("Segmented", () => {
  it("is a radio group by default", () => {
    const html = renderToStaticMarkup(
      <Segmented label="Pick" value="b" options={options} onPick={() => {}} />,
    )
    expect(html).toContain('role="radiogroup" aria-label="Pick"')
    expect(html).toMatch(/role="radio" aria-checked="false"[^>]*>A</)
    expect(html).toMatch(/role="radio" aria-checked="true"[^>]*>B</)
    expect(html).not.toContain("aria-selected")
    // One tab stop: the picked item, or the first while none is picked.
    expect(html).toMatch(/aria-checked="false" tabindex="-1"[^>]*>A</)
    expect(html).toMatch(/aria-checked="true" tabindex="0"[^>]*>B</)
    const none = renderToStaticMarkup(
      <Segmented label="Pick" value={"x" as "a"} options={options} onPick={() => {}} />,
    )
    expect(none).toMatch(/tabindex="0"[^>]*>A</)
    expect(none).toMatch(/tabindex="-1"[^>]*>B</)
  })

  it("is a tab list that names its panels in tab mode", () => {
    const html = renderToStaticMarkup(
      <Segmented
        mode="tab"
        idBase="v"
        label="Views"
        value="a"
        options={options}
        onPick={() => {}}
      />,
    )
    const { tab, panel } = tabIds("v", "a")
    expect(html).toContain('role="tablist" aria-label="Views"')
    expect(html).toContain(`role="tab" id="${tab}" aria-controls="${panel}" aria-selected="true"`)
    expect(html).toContain('aria-controls="v-panel-b" aria-selected="false"')
    expect(html).not.toContain("aria-checked")
  })
})
