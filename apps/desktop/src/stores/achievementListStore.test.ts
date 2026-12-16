// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { achievementView, listedSeries } from "@/domain/achievements"
import data from "@/generated/collection.json"
import { useAchievementListStore } from "./achievementListStore"

describe("a search for a quest's whole name", () => {
  it("finds every achievement the quest gives, past the other filters", () => {
    const quest = data.quests.find(q => (q.achievements?.length ?? 0) > 2)
    if (!quest?.achievements) throw new Error("no quest with achievements in the table")
    const view = achievementView(undefined)
    useAchievementListStore.setState({
      goal: 1,
      filter: "done",
      version: "1.0",
      hiddenShown: false,
    })
    const find = (query: string) => {
      useAchievementListStore.getState().find(query)
      const { series } = listedSeries(view, useAchievementListStore.getState())
      return series.flatMap(s => s.rows.map(r => r.info.id))
    }
    expect(find(quest.title)).toEqual(expect.arrayContaining(quest.achievements))
    expect(useAchievementListStore.getState().hiddenShown).toBe(false)
    // Only its whole name does.
    const loose = data.achievements.filter(a =>
      `${a.title}${a.desc}`.includes(quest.title.slice(0, -1)),
    )
    expect(find(quest.title.slice(0, -1)).length).toBe(loose.length)
  })
})
