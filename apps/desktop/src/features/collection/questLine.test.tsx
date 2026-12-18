// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { tagClass } from "@/components/Tag"
import { characterName } from "@/domain/anecdotes"
import {
  QUESTS,
  type QuestInfo,
  type QuestNeeds,
  type QuestPart,
  type QuestRow,
  type QuestStatus,
} from "@/domain/quests"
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

  it("shows when every summary is to show", async () => {
    // A server render reads the store as created, so it is created again with the tick stored.
    vi.resetModules()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => (key === "moongazer:quests:peekAll" ? "on" : null),
    })
    const { QuestLine: Line } = await import("./QuestLine")
    vi.unstubAllGlobals()
    vi.stubGlobal("location", { hash: "" })
    vi.stubGlobal("addEventListener", () => {})
    const info: QuestInfo = {
      kind: "world",
      title: "Fake quest",
      quests: [999001],
      icon: "FakeIcon",
      desc: "Fake summary",
    }
    const html = renderToStaticMarkup(<Line row={{ info, status: "todo", done: 0, total: 1 }} />)
    expect(html).toContain("Fake summary")
    expect(html).not.toContain(text.collection.peek)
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

describe("what an entry needs", () => {
  const render = (needs: QuestNeeds, row: Partial<QuestRow> = {}) =>
    renderToStaticMarkup(
      <QuestLine
        choice={row.chosen !== undefined}
        row={{
          info: { kind: "world", title: "Fake quest", quests: [999001], icon: "FakeIcon", needs },
          status: "todo",
          done: 0,
          total: 1,
          ...row,
        }}
      />,
    )
  const warned = tagClass({ tone: "warn" })
  const plain = tagClass()

  it("names the characters, in the warning color only while missing and still to do", () => {
    const needs = { characters: ["Albedo", "Klee"], any: true, level: 70 }
    const names = [characterName("Albedo"), characterName("Klee")]
    const tag = text.questPage.needsTag(names, needs)
    expect(render(needs)).toContain(tag)
    for (const row of [
      {},
      { needsMet: true },
      { needsMet: false, status: "done" },
      { needsMet: false, status: "missed" },
      { needsMet: false, chosen: "done" },
    ] as const) {
      expect(render(needs, row)).toContain(plain)
      expect(render(needs, row)).not.toContain(warned)
    }
    expect(render(needs, { needsMet: false })).toContain(warned)
  })

  it("says the friendship level a character has to be at", () => {
    const needs = { characters: ["Albedo"], friendship: 6 }
    const names = [characterName("Albedo")]
    const tag = text.questPage.needsTag(names, needs)
    expect(render(needs)).toContain(tag)
    expect(tag).not.toBe(text.questPage.needsTag(names, {}))
    expect(tag).toContain("6")
  })

  it("says how it unlocks over time", () => {
    for (const wait of ["sevenDays", "weekly", "daily"])
      expect(render({ wait })).toContain(text.questPage.wait[wait])
  })

  it("does not say how a missed one unlocks", () => {
    const html = render({ wait: "sevenDays" }, { status: "missed" })
    expect(html).not.toContain(text.questPage.wait.sevenDays)
  })

  it("has text for every wait in the bundled table", () => {
    for (const { needs } of QUESTS)
      if (needs?.wait) expect(text.questPage.waitTip[needs.wait]).toBeTruthy()
  })
})
