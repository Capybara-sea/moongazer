// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { en } from "@/i18n/en"
import { zh } from "@/i18n/zh"
import { clearOnEscape, SearchBox } from "./SearchBox"

const noop = () => undefined
const key = (name: string) => ({ key: name, preventDefault: vi.fn(), stopPropagation: vi.fn() })

describe("SearchBox", () => {
  it("is 180 px wide unless given a width, and hides the native clear button", () => {
    const html = renderToStaticMarkup(<SearchBox value="" label="Find" onChange={noop} />)
    expect(html).toContain("w-[180px]")
    expect(html).toContain('placeholder="Find"')
    expect(html).toContain("[&amp;::-webkit-search-cancel-button]:appearance-none")
    const wide = renderToStaticMarkup(
      <SearchBox value="" label="Find" onChange={noop} className="w-full" />,
    )
    expect(wide).toContain("w-full")
    expect(wide).not.toContain("w-[180px]")
  })

  it("shows the clear button only while it holds text", () => {
    const empty = renderToStaticMarkup(<SearchBox value="" label="Find" onChange={noop} />)
    expect(empty).not.toContain("<button")
    const held = renderToStaticMarkup(<SearchBox value="sword" label="Find" onChange={noop} />)
    expect(held).toContain(`aria-label="${zh.filters.clearSearch}"`)
    // The field is named on its own, so the button's name is not read as part of it.
    expect(held).toMatch(/<input[^>]*aria-label="Find"/)
    expect(en.filters.clearSearch).toBe("Clear search")
  })
})

describe("clearOnEscape", () => {
  it("empties a box holding text and stops Esc there, so a dialog stays open", () => {
    const onChange = vi.fn()
    const e = key("Escape")
    clearOnEscape("sword", onChange)(e)
    expect(onChange).toHaveBeenCalledWith("")
    expect(e.stopPropagation).toHaveBeenCalled()
    expect(e.preventDefault).toHaveBeenCalled()
  })

  it("lets Esc through on an empty box, and leaves other keys alone", () => {
    const onChange = vi.fn()
    const esc = key("Escape")
    clearOnEscape("", onChange)(esc)
    expect(esc.stopPropagation).not.toHaveBeenCalled()
    const enter = key("Enter")
    clearOnEscape("sword", onChange)(enter)
    expect(enter.stopPropagation).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })
})
