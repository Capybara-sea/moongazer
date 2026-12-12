// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { text } from "@/i18n"
import { targetText } from "./upgradeText"

const p = text.planner
const u = text.upgrade
const CAPS = [20, 40, 50, 60, 70, 80, 90]

describe("the upgrade panel", () => {
  it("names ascending, levelling and talent steps from where they start, as cards do", () => {
    const at80 = { level: 80, phase: 5 }
    const ascended = { level: 80, phase: 6 }
    expect(targetText({ kind: "ascend", from: at80, to: ascended }, CAPS)).toBe(
      u.ascend("80", "80★"),
    )
    const start = { level: 1, phase: 0 }
    expect(targetText({ kind: "level", from: start, to: ascended }, CAPS)).toBe(u.level("1", "80★"))
    const top = { level: 90, phase: 6 }
    expect(targetText({ kind: "level", from: start, to: top }, CAPS)).toBe(u.level("1", "90"))
    expect(targetText({ kind: "talent", talent: "skill", from: 8, to: 9 }, CAPS)).toBe(
      p.talentTitle(p.talents.skill, 8, 9),
    )
  })
})
