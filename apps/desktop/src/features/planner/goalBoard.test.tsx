// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { Account } from "@/domain/account"
import { EMPTY_PLAN, type Goal, materialTotals, type Plan, planCards } from "@/domain/plan"
import { text } from "@/i18n"
import { GoalBoard } from "./GoalBoard"
import { useSelecting } from "./useSelecting"

const t = text.planner
const noop = () => undefined
const account: Account = {
  characters: [
    {
      key: "HuTao",
      level: 80,
      ascension: 6,
      constellation: 0,
      talent: { auto: 1, skill: 9, burst: 9 },
    },
  ],
  weapons: [],
  artifacts: [],
  materials: new Map(),
  characterInfo: new Map(),
}

/** Hu Tao to `level`, which she has reached at 80. */
const huTao = (level: number): Goal => ({
  id: "hutao",
  kind: "character",
  key: "HuTao",
  to: { stage: { level, phase: 6 }, talents: { auto: 0, skill: 9, burst: 9 } },
})
const sword = (id: string): Goal => ({
  id,
  kind: "weapon",
  key: "MistsplitterReforged",
  to: { level: 90, phase: 6 },
})

type BoardProps = { goals: Goal[]; selected?: readonly string[] }

function Board({ goals, selected }: BoardProps) {
  const plan: Plan = { ...EMPTY_PLAN, goals }
  const cards = planCards(plan, account, new Map())
  const selecting = useSelecting(1, plan, cards)
  return (
    <GoalBoard
      plan={plan}
      cards={cards}
      totals={materialTotals(cards)}
      day={{ weekday: 0 }}
      flash={undefined}
      selecting={{ ...selecting, selected: selected && new Set(selected) }}
      onEdit={noop}
      onReplace={noop}
    />
  )
}

/** The ids of the cards above the completed goals and among them, in order. */
function render(goals: Goal[], selected?: readonly string[]) {
  const html = renderToStaticMarkup(<Board goals={goals} selected={selected} />)
  const cards = (part = "") => [...part.matchAll(/data-goal="([^"]*)"/g)].map(match => match[1])
  const [above, done] = html.split(`aria-label="${t.completed.title(1)}"`)
  return { html, above: cards(above), done: done === undefined ? undefined : cards(done) }
}

describe("the completed goals", () => {
  it("are folded away under the others, which alone are dragged", () => {
    const { html, above, done } = render([sword("a"), huTao(80), sword("b")])
    expect(above).toEqual(["a", "b"])
    expect(done).toEqual([])
    expect(html).toContain('aria-expanded="false"')
    expect(html.match(/data-drag-item/g)).toHaveLength(2)
  })

  it("leave no section behind, and go back to their place once aimed higher", () => {
    const { above, done } = render([sword("a"), huTao(90), sword("b")])
    expect(above).toEqual(["a", "hutao", "b"])
    expect(done).toBeUndefined()
  })

  it("show at once, as compact cards without a grip, when there are no others", () => {
    const { html, above, done } = render([huTao(80)])
    expect(above).toEqual([])
    expect(done).toEqual(["hutao"])
    expect(html).toContain(t.completed.all)
    expect(html).toContain(t.compactStatus.done)
    expect(html).toMatch(/<button[^>]* disabled=""[^>]* aria-expanded="true"/)
    expect(html).not.toContain("data-drag-item")
  })

  it("show and can be picked while goals are being selected", () => {
    const { html, done } = render([sword("a"), huTao(80)], ["hutao"])
    expect(done).toEqual(["hutao"])
    expect(html.match(/type="checkbox"/g)).toHaveLength(2)
    expect(html.match(/type="checkbox"[^>]* checked=""/g)).toHaveLength(1)
    expect(html).toContain(t.select.count(1))
  })
})
