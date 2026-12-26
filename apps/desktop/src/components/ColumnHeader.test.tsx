// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { text } from "@/i18n"
import { ColumnHeader } from "./ColumnHeader"

const options = [
  { value: 5, label: "5" },
  { value: 4, label: "4" },
  { value: 3, label: "3" },
]

describe("ColumnHeader's funnel", () => {
  const html = (picks: number[]) =>
    renderToStaticMarkup(
      <ColumnHeader
        asDiv
        label="Stars"
        filterBy={{ picks, all: "All", options, onPick: () => {} }}
      />,
    )

  it("is filled and says how many are picked, only while some are", () => {
    expect(html([])).toContain(`aria-label="${text.filters.column("Stars")}"`)
    expect(html([])).toContain('fill="none"')
    expect(html([5, 3])).toContain(`aria-label="${text.filters.picked("Stars", 2)}"`)
    expect(html([5, 3])).toContain('fill="currentColor"')
  })
})
