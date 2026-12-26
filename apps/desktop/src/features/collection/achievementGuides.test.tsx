// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { text } from "@/i18n"
import { SeriesCard } from "./SeriesCard"

// The router reads the hash and listens for changes when loaded; tests run without a window.
vi.hoisted(() => {
  vi.stubGlobal("location", { hash: "" })
  vi.stubGlobal("addEventListener", () => {})
})

describe("achievement guides", () => {
  it("shows one set of guide buttons for a multi-tier achievement", () => {
    const info = { id: 1, goal: 1, title: "Fake achievement", target: 1, primogems: 5, desc: "" }
    const rows = [
      { info, done: true },
      { info: { ...info, id: 2, target: 2 }, done: false },
    ]
    const html = renderToStaticMarkup(
      <SeriesCard series={{ goal: 1, rows }} goalName={undefined} />,
    )
    // The Chinese UI's default sources.
    expect(html.match(/<button /g)).toHaveLength(2)
    const { searchGuide } = text.collection
    for (const label of [searchGuide.bilibili, searchGuide.miyoushe]) {
      expect(html).toContain(`aria-label="${label(info.title)}"`)
    }
  })
})
