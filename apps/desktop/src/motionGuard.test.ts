// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import controls from "./controls.css?raw"
import overrides from "./heroui-overrides.css?raw"
import index from "./index.css?raw"

const GUARDS = ["prefers-reduced-motion: no-preference", ':not([data-reduce-motion="true"])']

/**
 * Every transition, animation and press scale (--mg-press other than 1) that is
 * not inside both reduced-motion guards (RULES 5), as the blocks around it and
 * the declaration.
 */
function unguarded(css: string): string[] {
  const found: string[] = []
  const blocks: string[] = []
  let text = ""
  for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (ch === "{") {
      blocks.push(text.trim())
      text = ""
    } else if (ch === ";" || ch === "}") {
      const decl = text.trim()
      const motion =
        (/^(transition|animation)(-[a-z-]+)?\s*:/.test(decl) && !/:\s*none$/.test(decl)) ||
        (/^--mg-press\s*:/.test(decl) && !/:\s*1$/.test(decl))
      if (motion && !GUARDS.every(g => blocks.some(b => b.includes(g)))) {
        found.push(`${blocks.join(" > ")} > ${decl}`)
      }
      text = ""
      if (ch === "}") blocks.pop()
    } else {
      text += ch
    }
  }
  return found
}

describe("motion in the stylesheets", () => {
  it("is all behind the reduced-motion guards", () => {
    expect(overrides).toContain("--mg-press")
    expect(unguarded(overrides)).toEqual([])
    expect(controls).toContain("--mg-press")
    expect(unguarded(controls)).toEqual([])
    // The theme switch's reveal, which revealFrom starts only with motion on.
    expect(
      unguarded(index).filter(d => !d.includes(":active-view-transition-type(reveal)")),
    ).toEqual([])
  })

  it("finds motion outside the guards", () => {
    expect(unguarded(".a { transition: color 1s; }")).toHaveLength(1)
    expect(unguarded(".a::before { --mg-press: 0.97 }")).toHaveLength(1)
    expect(unguarded(".a::before { --mg-press: 1 }")).toEqual([])
    expect(
      unguarded("@media (prefers-reduced-motion: no-preference) { .a { animation: x 1s } }"),
    ).toHaveLength(1)
  })
})
