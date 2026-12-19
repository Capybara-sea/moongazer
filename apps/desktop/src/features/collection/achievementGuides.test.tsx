// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { text } from "@/i18n"
import { SeriesCard } from "./SeriesCard"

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
