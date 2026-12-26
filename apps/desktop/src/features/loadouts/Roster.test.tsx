// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { names } from "@/domain/gameData"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { Roster } from "./Roster"

it("shows every character with three manual controls and only opens builds for owned characters", () => {
  const characters = [
    {
      key: "Kaeya",
      level: 80,
      ascension: 6,
      constellation: 0,
      talent: { auto: 1, skill: 9, burst: 1 },
    },
    {
      key: "Lisa",
      level: 80,
      ascension: 5,
      constellation: 6,
      talent: { auto: 1, skill: 8, burst: 1 },
    },
  ]
  const html = renderToStaticMarkup(<Roster characters={characters} />)
  const count = Object.keys(names.characters).length
  expect(html.match(/role="radiogroup"/g)).toHaveLength(count)
  expect(html.match(/role="radio"/g)).toHaveLength(count * 3)
  expect(html.match(/aria-checked="true"/g)).toHaveLength(count)
  const t = text.loadouts
  expect(html.includes(t.openBuild(lookup("characters", "Kaeya").name))).toBe(true)
  expect(html.includes(t.openBuild(lookup("characters", "Amber").name))).toBe(false)
  expect(html.includes(t.unowned)).toBe(true)
  expect(html.includes(t.training(80, 6))).toBe(true)
  expect(html.includes("1 / 8 / 1")).toBe(true)
  const cards = html.split("<section").slice(1)
  expect(cards.filter(card => card.includes(`>${t.tiers.neutral}<`)).length).toBe(1)
  expect(cards.filter(card => card.includes(`>${t.tiers.collection}<`)).length).toBe(1)
})
