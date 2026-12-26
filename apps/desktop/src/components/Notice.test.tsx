// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { en } from "@/i18n/en"
import { zh } from "@/i18n/zh"
import { Notice } from "./Notice"

describe("Notice", () => {
  it("is a note with an info icon by default", () => {
    const html = renderToStaticMarkup(<Notice title="Read" detail="Why" />)
    expect(html).toContain('aria-label="Read"')
    expect(html).toContain("text-(--info)")
    expect(html).toContain("border-border bg-surface")
    expect(html).toContain(">Why</p>")
    expect(html).toContain('role="status"')
  })

  it("is a single grey line without a title", () => {
    const html = renderToStaticMarkup(<Notice detail="Only this" />)
    expect(html).toContain('aria-label="Only this"')
    expect(html).not.toContain("<h2")
    expect(html).toContain("text-muted leading-6")
  })

  it("is amber-edged as a warning, and red-iconed as an error", () => {
    const warn = renderToStaticMarkup(<Notice tone="warn" title="Mind" />)
    expect(warn).toContain("text-(--warn)")
    expect(warn).toContain("border-(--warn)/45")
    expect(warn).not.toContain("bg-surface")
    expect(renderToStaticMarkup(<Notice tone="err" title="Failed" />)).toContain("text-(--err)")
  })

  it("puts actions at the end", () => {
    const html = renderToStaticMarkup(
      <Notice
        title="Older"
        actions={
          <button type="button" id="go">
            Go
          </button>
        }
      />,
    )
    expect(html.indexOf('id="go"')).toBeGreaterThan(html.indexOf(">Older</h2>"))
  })

  it("has a close button only when it can be closed", () => {
    expect(renderToStaticMarkup(<Notice title="Note" />)).not.toContain("<button")
    const html = renderToStaticMarkup(<Notice title="Note" onClose={() => {}} />)
    expect(html).toContain("<button")
    expect(html).toContain("btn-s")
  })
})

describe("withReason", () => {
  it("joins with each language's colon", () => {
    expect(zh.withReason("a", "x")).toBe("a\uFF1Ax")
    expect(en.withReason("Save failed", "x")).toBe("Save failed: x")
  })
})
