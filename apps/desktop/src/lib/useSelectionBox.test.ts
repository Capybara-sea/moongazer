// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { selectionBox } from "./useSelectionBox"

const items = [
  { offsetLeft: 2, offsetWidth: 76 },
  { offsetLeft: 80, offsetWidth: 60 },
  { offsetLeft: 142, offsetWidth: 88 },
]

describe("selectionBox", () => {
  it("covers the picked item", () => {
    expect(selectionBox(items, 0)).toEqual({ x: 2, width: 76 })
    expect(selectionBox(items, 2)).toEqual({ x: 142, width: 88 })
  })

  it("is none when nothing is picked", () => {
    expect(selectionBox(items, -1)).toBeNull()
    expect(selectionBox(items, 3)).toBeNull()
  })

  it("is none while the group is hidden", () => {
    expect(selectionBox([{ offsetLeft: 0, offsetWidth: 0 }], 0)).toBeNull()
  })
})
