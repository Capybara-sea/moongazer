// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { QuestRow, QuestStatus } from "@/domain/quests"
import { text } from "@/i18n"

// The router reads the hash and listens for changes when loaded; tests run without a window.
vi.stubGlobal("location", { hash: "" })
vi.stubGlobal("addEventListener", () => {})
const { QuestLine } = await import("./QuestsPage")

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
