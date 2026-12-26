// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import assert from "node:assert/strict"
import { test } from "node:test"
import { listedAchievement, triggerQuests } from "./collection.ts"

const trigger = (triggerType: string, ...paramList: string[]) => ({
  triggerConfig: { triggerType, paramList },
})

test("an achievement's main quests are read from its trigger", () => {
  assert.deepEqual(
    triggerQuests(trigger("TRIGGER_FINISH_QUEST_OR", "9990101,9990203", "")),
    [99901, 99902],
  )
  assert.deepEqual(triggerQuests(trigger("TRIGGER_FINISH_PARENT_QUEST_AND", "99901")), [99901])
  assert.deepEqual(
    triggerQuests(trigger("TRIGGER_QUEST_GLOBAL_VAR_EQUAL", "9990101", "3")),
    [99901],
  )
  assert.deepEqual(triggerQuests(trigger("TRIGGER_OPEN_CHEST", "9990101")), [])
  assert.deepEqual(triggerQuests({}), [])
})

test("retired and unobtainable achievements are not listed", () => {
  assert.equal(listedAchievement({ id: 1 }), true)
  assert.equal(listedAchievement({ id: 1, isDisuse: true }), false)
  assert.equal(listedAchievement({ id: 84517 }), false)
})
