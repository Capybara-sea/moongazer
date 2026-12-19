// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { text } from "@/i18n"
import type { GuideSite } from "@/lib/backend"

const openGuideSearch = vi.fn(async (_site: GuideSite, _keyword: string) => {})
vi.mock("@/lib/backend", async importOriginal => ({
  ...(await importOriginal<typeof import("@/lib/backend")>()),
  openGuideSearch,
}))
vi.mock("@/components/Tip", () => ({ useTip: () => ({ props: {}, bubble: null }) }))
const { GuideButton } = await import("./GuideSearch")

type Button = ReactElement<{ "aria-label": string; onClick: () => void }>

describe("guide searches", () => {
  beforeEach(() => openGuideSearch.mockClear())

  it.each(["bilibili", "youtube", "miyoushe", "hoyolab"] as const)(
    "searches %s for the achievement with the platform's query",
    site => {
      const title = "Fake achievement"
      const { props } = GuideButton({ kind: "achievement", site, title }) as Button
      expect(props["aria-label"]).toBe(text.collection.searchGuide[site](title))
      props.onClick()
      const query =
        site === "bilibili" || site === "youtube"
          ? text.collection.searchKeyword(title)
          : text.achievementPage.guideKeyword(title)
      expect(openGuideSearch).toHaveBeenCalledWith(site, query)
    },
  )

  it.each([undefined, "Act I Fake quest"])(
    "keeps the quest title in the label with query %s",
    keyword => {
      const title = "Fake quest"
      const { props } = GuideButton({ kind: "quest", site: "youtube", title, keyword }) as Button
      expect(props["aria-label"]).toBe(text.collection.searchGuide.youtube(title))
      props.onClick()
      expect(openGuideSearch).toHaveBeenCalledWith(
        "youtube",
        text.collection.searchKeyword(keyword ?? title),
      )
    },
  )

  it.each(["bilibili", "miyoushe"] as const)("uses the anecdote query for %s", site => {
    const title = "Fake anecdote"
    const { props } = GuideButton({ kind: "anecdote", site, title }) as Button
    props.onClick()
    expect(openGuideSearch).toHaveBeenCalledWith(
      site,
      text.anecdotePage.guideKeyword(title, site === "bilibili"),
    )
  })
})
