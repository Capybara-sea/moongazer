// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { text } from "@/i18n"

const openVideoSearch = vi.fn(async (_keyword: string) => {})
vi.mock("@/lib/backend", () => ({ openVideoSearch }))
vi.mock("@/components/Tip", () => ({ useTip: () => ({ props: {}, bubble: null }) }))
const { VideoSearchButton } = await import("./VideoSearchButton")

type Button = ReactElement<{ "aria-label": string; onClick: () => void }>

describe("the video search button", () => {
  beforeEach(() => openVideoSearch.mockClear())

  it("searches for the title after the game's name", () => {
    const { props } = VideoSearchButton({ title: "Fake quest" }) as Button
    expect(props["aria-label"]).toBe(text.collection.searchVideo("Fake quest"))
    props.onClick()
    expect(openVideoSearch).toHaveBeenCalledWith(text.collection.searchKeyword("Fake quest"))
  })

  it("searches for the keyword where there is one, still named by the title", () => {
    const { props } = VideoSearchButton({
      title: "Fake quest",
      keyword: "Act I Fake quest",
    }) as Button
    expect(props["aria-label"]).toBe(text.collection.searchVideo("Fake quest"))
    props.onClick()
    expect(openVideoSearch).toHaveBeenCalledWith(text.collection.searchKeyword("Act I Fake quest"))
  })
})
