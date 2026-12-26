// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import { type Goal, goalName, planCards } from "@/domain/plan"
import { text } from "@/i18n"
import { CompactCard } from "./CompactCard"
import type { Selection } from "./Selecting"

const t = text.planner
const EMPTY: Account = {
  characters: [],
  weapons: [],
  artifacts: [],
  materials: new Map(),
  characterInfo: new Map(),
}
const goal: Goal = {
  id: "a",
  kind: "character",
  key: "HuTao",
  to: { stage: { level: 90, phase: 6 }, talents: { auto: 0, skill: 10, burst: 9 } },
}

function render(selection?: Selection) {
  const [card] = planCards({ goals: [goal], focus: "important" }, EMPTY, new Map())
  if (!card) throw new Error("no card")
  return renderToStaticMarkup(
    <CompactCard card={card} selection={selection} onEdit={() => undefined} />,
  )
}

describe("a compact card", () => {
  it("shows the levels now and aimed at, a talent not in the goal as it is", () => {
    const html = render()
    expect(html).toContain(goalName(goal))
    expect(html).toContain("1/1/1 → ")
    expect(html).toContain(">1/10/9<")
    expect(html).toContain(t.editLabel(goalName(goal)))
    // The upgrade panel finds the card by it.
    expect(html).toContain('data-goal="a"')
    expect(html).not.toContain('type="checkbox"')
  })

  it("is a checkbox as a whole while goals are being selected", () => {
    const html = render({ selected: true, toggle: () => undefined })
    expect(html).toMatch(/<input type="checkbox"[^>]* checked=""/)
    expect(html).toContain(`aria-label="${t.select.goal(goalName(goal))}"`)
    expect(html).toContain("inert")
  })
})
