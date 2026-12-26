// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { text } from "@/i18n"
import { GUIDE_SITES, type GuideSite } from "@/lib/backend"

// The router reads the hash and listens for changes when loaded; tests run without a window.
vi.hoisted(() => {
  vi.stubGlobal("location", { hash: "" })
  vi.stubGlobal("addEventListener", () => {})
})

// Rendered on the "server", a store hook reads only its initial state.
let sites: readonly GuideSite[] = []
vi.mock("@/stores/guideStore", () => ({
  useGuideStore: <T,>(pick: (state: { sites: readonly GuideSite[] }) => T) => pick({ sites }),
}))
const { openGuideSearch } = vi.hoisted(() => ({
  openGuideSearch: vi.fn(async (_site: string, _keyword: string) => {}),
}))
vi.mock("@/lib/backend", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/backend")>()),
  openGuideSearch,
}))
const { GuideButton, GuideSearch, guideQuery } = await import("./GuideSearch")

type Element = ReactElement<{ children: Element; onClick: () => void }>

const { searchGuide, searchKeyword } = text.collection
const render = () =>
  renderToStaticMarkup(<GuideSearch kind="achievement" title="Fake achievement" />)

describe("the guide search button", () => {
  beforeEach(() => openGuideSearch.mockClear())

  it("is gone with every source off", () => {
    sites = []
    expect(render()).toBe("")
  })

  it("has a button for each source turned on, in their order", () => {
    sites = ["youtube", "hoyolab"]
    const html = render()
    expect(html.match(/<button /g)).toHaveLength(2)
    const at = (site: "youtube" | "hoyolab") =>
      html.indexOf(`aria-label="${searchGuide[site]("Fake achievement")}"`)
    expect(at("youtube")).toBeGreaterThan(-1)
    expect(at("hoyolab")).toBeGreaterThan(at("youtube"))
  })

  it.each(GUIDE_SITES)("searches %s for a quest's own keyword", site => {
    const props = { kind: "quest", title: "Fake part", keyword: "Fake quest Fake part" } as const
    // The tip, then the button.
    const button = (GuideButton({ site, ...props }) as Element).props.children
    button.props.onClick()
    expect(openGuideSearch).toHaveBeenCalledWith(site, searchKeyword(props.keyword))
  })
})

describe("guide queries", () => {
  it.each(GUIDE_SITES)("searches %s for the achievement with the platform's query", site => {
    const title = "Fake achievement"
    const query =
      site === "bilibili" || site === "youtube"
        ? searchKeyword(title)
        : text.achievementPage.guideKeyword(title)
    expect(guideQuery(site, { kind: "achievement", title })).toBe(query)
  })

  it.each([undefined, "Act I Fake quest"])("searches a quest by %s", keyword => {
    const title = "Fake quest"
    expect(guideQuery("youtube", { kind: "quest", title, keyword })).toBe(
      searchKeyword(keyword ?? title),
    )
  })

  it.each(["bilibili", "miyoushe"] as const)("uses the anecdote query for %s", site => {
    const title = "Fake anecdote"
    expect(guideQuery(site, { kind: "anecdote", title })).toBe(
      text.anecdotePage.guideKeyword(title, site === "bilibili"),
    )
  })
})
