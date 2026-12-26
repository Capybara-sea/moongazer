// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it } from "vitest"
import type { PanelRead } from "@/lib/backend/enhancement"
import { flower } from "./fixtures/artifacts"
import { overlayActivity } from "./overlayActivity"
import { followCharacter, panelDisplay, panelIndex } from "./panel"
import { salvageReader } from "./salvage"

const page: PanelRead = {
  view: "character",
  character: 0,
  size: [1920, 1080],
  list: false,
  grid: [],
  active: null,
  slot: null,
  set: null,
  main: null,
  stats: [],
}
const unreadable = { ...page, character: null }
const fade: PanelRead = { ...unreadable, view: "unknown" }
const list: PanelRead = { ...unreadable, view: "artifact", list: true, slot: 3 }
const known = { character: "Test" }

it("waits quietly for the artifact tab and follows a remembered character into the list", () => {
  const activity = overlayActivity()
  expect(activity.standby()).toBe(true)
  for (const panel of [null, fade, page, unreadable, { ...page, view: "inventory" as const }]) {
    expect(activity.observe(panel, false, false, 10)).toBe(false)
    expect(activity.delay(true)).toBe(2500)
  }
  const start = followCharacter(undefined, page.view, known, 50)
  const next = followCharacter(start.context, list.view, {}, 2550)
  expect(next.focus.character).toBe(known.character)
  for (const panel of [
    { ...page, view: "artifact" as const },
    { ...page, list: true },
    list,
    { ...unreadable, view: "enhancement" as const },
  ]) {
    expect(activity.observe(panel, false, false, 2550)).toBe(true)
    expect(activity.standby()).toBe(false)
    expect(activity.delay(false)).toBe(150)
    expect(activity.delay(true)).toBe(0)
    expect(activity.observe(page, false, false, 2600)).toBe(false)
  }
})

it("holds a missed frame briefly but immediately hides on focus loss and definite exits", () => {
  const activity = overlayActivity()
  activity.observe(list, false, false, 500)
  expect(activity.observe(fade, false, false, 900)).toBe(true)
  expect(activity.observe(null, false, true, 1750)).toBe(true)
  expect(activity.observe(fade, false, false, 2001)).toBe(false)
  for (const exit of [null, page, { ...page, view: "inventory" as const }]) {
    activity.observe(list, false, false, 3000)
    expect(activity.observe(exit, false, false, 3050)).toBe(false)
    expect(activity.observe(fade, false, false, 3100)).toBe(false)
  }
})

it("wakes the radar only on the salvage heading and drops it without reviving equipment", () => {
  const activity = overlayActivity()
  const radar = salvageReader()
  const observe = (panel: PanelRead | null, at: number) => {
    const salvage = radar(panel, [], {}, at)
    return [activity.observe(panel, !!salvage, false, at), !!salvage]
  }
  expect(observe(fade, 0)).toEqual([false, false])
  expect(observe(list, 100)).toEqual([true, false])
  expect(observe({ ...unreadable, view: "salvage" }, 200)).toEqual([true, true])
  expect(observe(fade, 1400)).toEqual([true, true])
  expect(observe(fade, 2201)).toEqual([false, false])
  expect(activity.delay(false)).toBe(2500)
  expect(observe({ ...unreadable, view: "salvage" }, 3200)).toEqual([true, true])
  expect(observe(list, 3300)).toEqual([true, false])
  expect(observe(null, 3400)).toEqual([false, false])
})

it("keeps the table through intermittent name loss without trusting the last display", () => {
  const display = panelDisplay()
  const start = followCharacter(undefined, page.view, known, 100)
  expect(display(page, start.focus, "", 100).character).toBe(known.character)
  const miss = followCharacter(start.context, "character", {}, 500)
  expect(miss.context?.character).toBe(known.character)
  expect(miss.context?.seenAt).toBeUndefined()
  expect(display(unreadable, miss.focus, "", 500).character).toBe(known.character)
  expect(display(fade, {}, "", 1000).character).toBe(known.character)
  const unconfirmed = followCharacter(miss.context, list.view, { slot: "goblet" }, 1300)
  expect(display(list, unconfirmed.focus, "", 1300).character).toBe(known.character)
  for (let n = 2000; n < 12000; n += 2000) {
    display(page, known, "", n)
    expect(display(unreadable, {}, "", n + 1100).character).toBe(known.character)
    expect(display(unreadable, {}, "", n + 1800).character).toBe(known.character)
  }
  expect(display(unreadable, {}, "", 13001).character).toBeUndefined()
})

it("drops stale slot and tile details on returning to the character page", () => {
  const display = panelDisplay()
  const item = { ...known, carried: true, slot: "goblet" as const, index: 1 }
  display(list, item, "", 1000)
  const lost = display(fade, {}, "", 1200)
  expect(lost.slot).toBe("goblet")
  expect(lost.index).toBeUndefined()
  const partial = display({ ...list, slot: null }, known, "", 1600)
  expect(partial.slot).toBe("goblet")
  expect(partial.index).toBeUndefined()
  expect(display(list, { ...item, slot: "sands", index: 2 }, "", 1800).slot).toBe("sands")
  const returned = display(unreadable, {}, "", 2000)
  expect(returned.character).toBe(known.character)
  expect(returned.slot).toBeUndefined()
  expect(returned.carried).toBeUndefined()
  expect(returned.index).toBeUndefined()
  expect(display(page, { character: "Next" }, "", 2200).character).toBe("Next")
  expect(display(fade, {}, "", 2300).character).toBe("Next")
})

it("clears the table after leaving the game, entering inventory or going back in time", () => {
  for (const next of [null, { ...page, view: "inventory" as const }]) {
    const display = panelDisplay()
    display(page, known, "", 1000)
    display(next, {}, "", 1200)
    expect(display(fade, {}, "", 1300).character).toBeUndefined()
  }
  const display = panelDisplay()
  display(page, known, "", 1000)
  expect(display(fade, {}, "", 500).character).toBeUndefined()
})

it("uses the recognized Remove badge to resume a list with no character header", () => {
  const index = panelIndex([flower], ["Kaeya"])
  const equipped = { ...list, character: 0, slot: 0, set: 0, main: 0, stats: [0, 1, 2, 3] }
  const start = followCharacter(undefined, list.view, index.match(equipped), 100)
  expect(start.focus.character).toBe("Kaeya")
  expect(start.focus.index).toBe(0)
  const switchItem = followCharacter(start.context, list.view, index.match(list), 500)
  expect(switchItem.focus.character).toBe("Kaeya")
  expect(switchItem.focus.index).toBeUndefined()
  expect(switchItem.focus.carried).toBe(true)
})
