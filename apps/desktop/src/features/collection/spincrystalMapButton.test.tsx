// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { text } from "@/i18n"
import { SpincrystalMapButton } from "./SpincrystalMapButton"

const label = "Example"

function render(markers: number[]) {
  return renderToStaticMarkup(<SpincrystalMapButton label={label} markers={markers} />)
}

describe("spincrystal locations", () => {
  it("leaves the location alone without a marker", () => {
    expect(render([])).toBe("")
  })

  it("labels a direct link by the item name", () => {
    const html = render([15])
    expect(html).toContain(text.spincrystalPage.openMap(label))
    expect(html).not.toContain("aria-haspopup")
  })

  it("offers one menu for alternate locations", () => {
    const html = render([17, 23])
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toMatch(/aria-haspopup="(true|menu)"/)
    expect(html).toContain(text.spincrystalPage.openMap(label))
  })
})
