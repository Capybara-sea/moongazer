// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { AnecdoteRow } from "@/domain/anecdotes"
import { text } from "@/i18n"
import { AnecdoteItem } from "./AnecdoteBody"

// The router reads the hash and listens for changes when loaded; tests run without a window.
vi.hoisted(() => {
  vi.stubGlobal("location", { hash: "" })
  vi.stubGlobal("addEventListener", () => {})
})

const t = text.anecdotePage
const label = text.collection.searchGuide.bilibili("Fake anecdote")

function row(recorded: boolean): AnecdoteRow {
  return {
    info: {
      id: 999001,
      area: 1,
      character: "FakeCharacter",
      title: "Fake anecdote",
      summary: "Fake summary",
      place: "Fake place",
    },
    status: recorded ? "recorded" : "waiting",
    recorded,
    left: recorded ? 0 : 1,
    needs: [],
  }
}

describe("the anecdote item's guide searches", () => {
  it("sits in the tips box of an anecdote still to do", () => {
    const html = renderToStaticMarkup(<AnecdoteItem row={row(false)} />)
    expect(html).toContain(`aria-label="${label}"`)
  })

  it("is not shown once the anecdote is recorded", () => {
    const html = renderToStaticMarkup(<AnecdoteItem row={row(true)} />)
    expect(html).not.toContain(label)
  })

  it("searches by the anecdote's title after the guide's words", () => {
    expect(t.guideKeyword("Fake anecdote", true)).toBe(`${t.guideKeyword("", true)}Fake anecdote`)
    expect(t.guideKeyword("", true).trim()).not.toBe("")
    expect(t.guideKeyword("", false)).not.toBe(t.guideKeyword("", true))
  })
})
