// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { QuestPart, QuestRow, QuestStatus } from "@/domain/quests"
import { text } from "@/i18n"

// The router reads the hash and listens for changes when loaded; tests run without a window.
vi.stubGlobal("location", { hash: "" })
vi.stubGlobal("addEventListener", () => {})
const { QuestLine } = await import("./QuestLine")
const { QuestParts } = await import("./QuestParts")
const { VideoSearchButton } = await import("./VideoSearchButton")

const line = (status: QuestStatus | undefined, desc?: string, chosen?: QuestStatus) => {
  const row: QuestRow = {
    info: { kind: "world", title: "Fake quest", quests: [999001], icon: "FakeIcon", desc },
    status,
    done: 0,
    total: 1,
    chosen,
  }
  return renderToStaticMarkup(<QuestLine row={row} choice={chosen !== undefined} />)
}

describe("a quest line's summary", () => {
  it.each(["done", "progress"] as const)("shows when %s", status => {
    const html = line(status, "Fake summary")
    expect(html).toContain("Fake summary")
    expect(html).not.toContain(text.collection.peek)
  })

  it.each([
    ["todo", undefined],
    ["missed", undefined],
    [undefined, undefined],
    ["todo", "done"],
  ] as const)("stays behind a button when %s in a choice %s", (status, chosen) => {
    const html = line(status, "Fake summary", chosen)
    expect(html).not.toContain("Fake summary")
    expect(html).toContain(`aria-label="${text.collection.peek} Fake quest"`)
  })

  it("has no button without a summary", () => {
    expect(line("todo")).not.toContain(text.collection.peek)
  })
})

describe("an entry of several main quests", () => {
  const parts: QuestPart[] = [
    { id: 999001, name: "First fake part", status: "done" },
    { id: 999002, name: "Second fake part", status: "todo" },
  ]
  const render = (row: Partial<QuestRow>, nested = false) =>
    renderToStaticMarkup(
      <QuestLine
        row={{
          info: { kind: "world", title: "Fake quest", quests: [999001, 999002], icon: "FakeIcon" },
          status: "progress",
          done: 1,
          total: 2,
          ...row,
        }}
        nested={nested}
      />,
    )

  it.each([false, true])("has a closed button for them, nested %s", nested => {
    const html = render({ parts }, nested)
    expect(html).toContain(`aria-expanded="false"`)
    expect(html).toContain(`aria-label="${text.questPage.parts("Fake quest")}"`)
    expect(html).not.toContain("First fake part")
    expect(render({}, nested)).not.toContain("aria-expanded")
  })

  it("lists each with its status, the one searched for marked", () => {
    const html = renderToStaticMarkup(
      <QuestParts parts={parts} title="Fake quest" query=" second " />,
    )
    expect(html).toContain("First fake part")
    expect(html).toContain(text.questPage.status.done)
    expect(html).toContain(text.questPage.status.todo)
    expect(html).toMatch(/<mark[^>]*>Second<\/mark> fake part/)
    expect(html.match(/<mark/g)?.length).toBe(1)
  })

  it("has a video search on those left to do only", () => {
    const html = renderToStaticMarkup(<QuestParts parts={parts} title="Fake quest" query="" />)
    const label = (name: string) => renderToStaticMarkup(<VideoSearchButton title={name} />)
    expect(html).toContain(label("Second fake part"))
    expect(html).not.toContain(label("First fake part"))
  })
})

describe("an entry's achievements", () => {
  const info = { id: 999, goal: 1, title: "Fake feat", desc: "", target: 1, primogems: 5 }
  const render = (done?: boolean) =>
    renderToStaticMarkup(
      <QuestLine
        row={{
          info: { kind: "world", title: "Fake quest", quests: [999001], icon: "FakeIcon" },
          status: "todo",
          done: 0,
          total: 1,
          achievements: [
            { info, done: done === undefined ? undefined : true },
            { info: { ...info, id: 998 }, done },
          ],
        }}
      />,
    )

  it("are counted, or only numbered when not read", () => {
    expect(render(false)).toContain(text.questPage.achievements(1, 2))
    expect(render(true)).toContain(text.questPage.achievements(2, 2))
    expect(render()).toContain(text.questPage.achievementCount(2))
    expect(line("todo")).not.toContain(text.questPage.achievementCount(0))
  })
})
