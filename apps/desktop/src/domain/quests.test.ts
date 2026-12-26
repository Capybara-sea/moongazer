// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { parseAccount } from "./account"
import {
  foundInParts,
  listedQuests,
  QUEST_KINDS,
  QUESTS,
  type QuestFilters,
  questItems,
  questView,
} from "./quests"

const act = QUESTS.find(q => q.kind === "archon" && q.quests.length > 1)
const hangout = QUESTS.find(q => q.kind === "hangout")
if (!act || !hangout?.hangout) throw new Error("the bundled table has no Archon act or hangout")
const [first = 0, second = 0] = act.quests
const series = QUESTS.filter(q => q.kind === "archon" && q.series === act.series)
const described = QUESTS.find(q => q.desc)
if (series.length < 2 || !described?.desc) throw new Error("the bundled table has no series")

const account = (collections: object) =>
  parseAccount({ format: "GOOD", gi_collections: collections })
const rowOf = (view: ReturnType<typeof questView>, title: string) =>
  view?.rows.find(r => r.info.title === title)

describe("questView", () => {
  it("has every kind from the bundled table", () => {
    for (const kind of QUEST_KINDS) expect(QUESTS.some(q => q.kind === kind)).toBe(true)
  })

  it("is undefined without a quest list", () => {
    expect(questView(account({ recipes: { 1: 0 } }))).toBeUndefined()
  })

  it("counts an act done when all its main quests are, under way when one is started", () => {
    const done = questView(account({ quests: { finished: act.quests } }))
    expect(rowOf(done, act.title)).toMatchObject({ status: "done", done: act.quests.length })
    const started = questView(account({ quests: { finished: [first] } }))
    expect(rowOf(started, act.title)?.status).toBe("progress")
    const accepted = questView(account({ quests: { finished: [], active: [second] } }))
    expect(rowOf(accepted, act.title)?.status).toBe("progress")
    expect(rowOf(questView(account({ quests: { finished: [] } })), act.title)?.status).toBe("todo")
  })

  it("counts a hangout act done when all its endings are claimed", () => {
    const endings = (values: string[]) =>
      questView(
        account({
          quests: { finished: [] },
          hangouts: {
            [hangout.hangout ?? 0]: { endings: Object.fromEntries(values.map((v, i) => [i, v])) },
          },
        }),
      )
    expect(rowOf(endings(["claimed", "claimed"]), hangout.title)?.status).toBe("done")
    expect(rowOf(endings(["claimed", "locked"]), hangout.title)).toMatchObject({
      status: "progress",
      done: 1,
      total: 2,
    })
    const unread = questView(account({ quests: { finished: [] } }))
    expect(rowOf(unread, hangout.title)?.status).toBeUndefined()
    expect(unread?.kinds.hangout).toBeUndefined()
  })

  it("lists by kind, city, status and a search in the act and title", () => {
    const view = questView(account({ quests: { finished: act.quests } }))
    if (!view) throw new Error("no view")
    const all = {
      kind: "all",
      city: [],
      status: [],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: false,
    } as const
    expect(listedQuests(view, all).length).toBe(QUESTS.length)
    expect(listedQuests(view, { ...all, kind: "hangout" }).every(r => !r.info.city)).toBe(true)
    expect(listedQuests(view, { ...all, city: ["other"] }).every(r => !r.info.city)).toBe(true)
    expect(listedQuests(view, { ...all, status: ["done"] }).map(r => r.info.title)).toContain(
      act.title,
    )
    expect(listedQuests(view, { ...all, query: act.title }).length).toBeGreaterThan(0)
  })

  it("searches the summaries of entries done or under way only, or all where all show", () => {
    const found = (collections: object, peekAll = false) => {
      const view = questView(account(collections))
      if (!view) throw new Error("no view")
      return listedQuests(view, {
        kind: "all",
        city: [],
        status: [],
        query: described.desc ?? "",
        onlyChosen: false,
        onlyOwned: false,
        peekAll,
      }).some(r => r.info === described)
    }
    expect(found({ quests: { finished: described.quests } })).toBe(true)
    expect(found({ quests: { finished: [], active: described.quests } })).toBe(true)
    expect(found({ quests: { finished: [] } })).toBe(false)
    expect(found({ quests: { finished: [] } }, true)).toBe(true)
  })

  it("names each main quest of an entry of several, and says which are done", () => {
    for (const q of QUESTS)
      expect(q.parts?.length ?? 1).toBe(q.kind === "hangout" ? 1 : q.quests.length)
    const view = questView(account({ quests: { finished: [first], active: [second] } }))
    const parts = rowOf(view, act.title)?.parts
    expect(parts?.map(p => p.id)).toEqual(act.quests)
    expect(parts?.map(p => p.name)).toEqual(act.parts)
    expect(parts?.slice(0, 2).map(p => p.status)).toEqual(["done", "progress"])
    expect(parts?.slice(2).every(p => p.status === "todo")).toBe(true)
    const single = QUESTS.find(q => q.quests.length === 1)
    expect(view?.rows.find(r => r.info === single)?.parts).toBeUndefined()
  })

  it("says which of an entry's achievements are done, where the snapshot has them", () => {
    const info = QUESTS.find(q => (q.achievements?.length ?? 0) > 2)
    const [done = 0, todo = 0, later = 0] = info?.achievements ?? []
    const given = (achievements: object) =>
      questView(
        parseAccount({
          format: "GOOD",
          gi_collections: { quests: { finished: [] } },
          ...achievements,
        }),
      )
        ?.rows.find(r => r.info === info)
        ?.achievements?.map(a => [a.info.id, a.done])
    expect(given({})).toEqual(info?.achievements?.map(id => [id, undefined]))
    const read = given({
      gi_achievements: [done],
      gi_achievement_progress: { [todo]: { progress: 0, total: 1 } },
    })
    expect(read).toEqual([
      [done, true],
      [todo, false],
    ])
    expect(read?.some(([id]) => id === later)).toBe(false)
    const none = questView(account({ quests: { finished: [] } }))
    expect(none?.rows.find(r => !r.info.achievements)?.achievements).toBeUndefined()
  })

  it.each([
    { what: "one", needs: { characters: ["Albedo"] } },
    { what: "every one", needs: { characters: ["Albedo", "Klee"] } },
    { what: "any one", needs: { characters: ["Albedo", "Klee"], any: true } },
    { what: "one at a level", needs: { characters: ["Albedo"], level: 70 } },
  ])("says whether the account has the characters an entry needs: $what", ({ needs }) => {
    const row = QUESTS.find(q => q.needs?.characters)
    if (!row) throw new Error("the bundled table has no quest that needs a character")
    const kept = row.needs
    const met = (...characters: [string, number][]) =>
      questView(
        parseAccount({
          format: "GOOD",
          characters: characters.map(([key, level]) => ({ key, level })),
          gi_collections: { quests: { finished: [] } },
        }),
      )?.rows.find(r => r.info === row)?.needsMet
    row.needs = needs
    try {
      expect(met()).toBeUndefined()
      expect(met(["Amber", 90])).toBe(false)
      expect(met(["Albedo", 69])).toBe(
        needs.characters.length === 1 || needs.any ? !needs.level : false,
      )
      expect(met(["Albedo", 70], ["Klee", 1])).toBe(true)
    } finally {
      row.needs = kept
    }
  })

  it("checks the friendship an entry needs where the snapshot has it", () => {
    const row = QUESTS.find(q => q.needs?.friendship)
    if (!row) throw new Error("the bundled table has no quest that needs a friendship level")
    const [key = ""] = row.needs?.characters ?? []
    const level = row.needs?.friendship ?? 0
    const met = (friendship?: number) =>
      questView(
        parseAccount({
          format: "GOOD",
          characters: [{ key, level: 1 }],
          gi_collections: { quests: { finished: [] } },
          ...(friendship === undefined ? {} : { gi_characters: { [key]: { friendship } } }),
        }),
      )?.rows.find(r => r.info === row)
    expect(met(level - 1)).toMatchObject({ needsMet: false })
    expect(met(level - 1)?.lacks).toBeUndefined()
    expect(met(level)?.needsMet).toBe(true)
    expect(met()?.needsMet).toBe(true)
  })

  it("finds an entry by the name of a main quest, done or not", () => {
    const view = questView(account({ quests: { finished: [] } }))
    // Named like nothing of its entry's own.
    const row = view?.rows.find(r => foundInParts(r, r.info.parts?.[1] ?? ""))
    if (!view || !row) throw new Error("the bundled table has no such quest")
    const query = row.info.parts?.[1] ?? ""
    expect(
      listedQuests(view, {
        kind: "all",
        city: [],
        status: [],
        query,
        onlyChosen: false,
        onlyOwned: false,
        peekAll: false,
      }),
    ).toContain(row)
    expect(foundInParts(row, row.info.title)).toBe(false)
    expect(foundInParts(row, "")).toBe(false)
  })

  it("puts a series' listed entries together, its progress made of theirs", () => {
    const all: QuestFilters = {
      kind: "archon",
      city: [],
      status: [],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: false,
    }
    const itemOf = (finished: number[], filters = all) => {
      const view = questView(account({ quests: { finished } }))
      if (!view) throw new Error("no view")
      return questItems(view, filters).find(i => i.series === act.series)
    }
    const whole = series.flatMap(q => q.quests)
    expect(itemOf(whole)).toMatchObject({ status: "done", done: series.length })
    expect(itemOf(whole)?.rows.length).toBe(series.length)
    expect(itemOf(act.quests)).toMatchObject({ status: "progress", done: 1, total: series.length })
    expect(itemOf([])?.status).toBe("todo")
    const kept = itemOf(act.quests, { ...all, status: ["done"] })
    expect(kept?.rows.map(r => r.info.title)).toEqual([act.title])
    expect(kept?.total).toBe(series.length)
  })

  it.each([
    // Selenic Chronicles, in the game's order.
    { count: 17, order: [76035, 76036, 76029, 76050, 76052, 76122, 76118, 76123] },
    // Secret Tsarist Assignment.
    { count: 19, order: [77664, 77669, 77681, 77686, 77689, 77694] },
    // The Meeting Points: each one's opening quest, then its last.
    { count: 26, order: [76650, 76654, 76651, 76655, 77677, 77227, 77241, 77226, 77251] },
    { count: 3, order: [71107, 71108, 71109] },
    { count: 3, order: [73279, 73281, 73282] },
    { count: 3, order: [74034, 74035, 74036] },
    // Sandrone's tea parties.
    { count: 16, order: [70114, 73356, 74248, 75238, 76180, 76187] },
  ])("puts the $count world quests of $order.0's series together", ({ count, order }) => {
    const name = QUESTS.find(q => q.quests[0] === order[0])?.series
    expect(name).toBeTruthy()
    const ids = QUESTS.filter(q => q.kind === "world" && q.series === name).map(q => q.quests[0])
    expect(ids.length).toBe(count)
    expect(ids.filter(id => order.includes(id ?? 0))).toEqual(order)
  })

  it("counts a choice once, done when one of its quests is, and lists it together", () => {
    const choice = QUESTS.filter(
      q => q.choice !== undefined && q.choice === QUESTS.find(c => c.choice)?.choice,
    )
    const [taken, other] = choice
    if (!taken || !other) throw new Error("the bundled table has no choice")
    const world = (finished: number[]) => questView(account({ quests: { finished } }))?.kinds.world
    const none = world([])
    expect(world(taken.quests)).toEqual({ done: (none?.done ?? 0) + 1, total: none?.total })
    expect(world([...taken.quests, ...other.quests])?.done).toBe((none?.done ?? 0) + 1)

    const view = questView(account({ quests: { finished: taken.quests } }))
    if (!view) throw new Error("no view")
    const todo: QuestFilters = {
      kind: "world",
      city: [],
      status: ["todo"],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: false,
    }
    expect(listedQuests(view, todo).some(r => r.info.choice === taken.choice)).toBe(false)
    const item = questItems(view, { ...todo, status: ["done"] }).find(i => i.choice)
    expect(item).toMatchObject({ status: "done", done: 0, total: 0 })
    expect(item?.rows.map(r => [r.status, r.chosen])).toEqual(
      choice.map(q => [q === taken ? "done" : "todo", "done"]),
    )
  })

  it.each([
    [20602, 20603],
    [76126, 76138],
  ])("counts the choice of %i and %i done by either", (...ids) => {
    const world = (finished: number[]) => questView(account({ quests: { finished } }))?.kinds.world
    const none = world([])
    for (const id of ids) expect(world([id])).toEqual({ done: 1, total: none?.total })
    expect(world(ids)).toEqual({ done: 1, total: none?.total })
  })

  it("tells the chapters of the palace maid's training apart by their quests' names", () => {
    const ids = [77259, 77260, 77261, 77262, 77263, 77264]
    const maid = QUESTS.filter(q => q.quests.some(id => ids.includes(id)))
    expect(maid.map(q => q.quests)).toEqual(ids.map(id => [id]))
    expect(new Set(maid.map(q => q.title)).size).toBe(ids.length)
    expect(maid[0]?.series).toBeTruthy()
    for (const q of maid) expect(q).toMatchObject({ act: maid[0]?.series, city: 8 })
    expect(new Set(maid.map(q => q.series)).size).toBe(1)
  })

  it("counts The Chasm Delvers done without its optional guide", () => {
    const chasm = QUESTS.find(q => q.quests.includes(71037))
    expect(chasm?.quests.length).toBe(7)
    expect(chasm?.quests.some(id => id === 71048 || id === 71049)).toBe(false)
  })

  it.each([
    { id: 75169, after: 75148, underWay: "progress" },
    { id: 76125, after: 6016, underWay: "missed" },
  ])("marks $id missed after $after unless it was done", ({ id, after, underWay }) => {
    const statusOf = (finished: number[], active: number[] = []) =>
      questView(account({ quests: { finished, active } }))?.rows.find(r => r.info.quests[0] === id)
        ?.status
    expect(statusOf([])).toBe("todo")
    expect(statusOf([], [id])).toBe("progress")
    expect(statusOf([after])).toBe("missed")
    expect(statusOf([after], [id])).toBe(underWay)
    expect(statusOf([after, id])).toBe("done")
  })

  it("lists An Unwavering Culinary Dream once, without its guide", () => {
    expect(QUESTS.some(q => q.quests.includes(73246))).toBe(false)
    expect(QUESTS.filter(q => q.quests.includes(73013)).length).toBe(1)
  })

  it("leaves out the Selenic Chronicles' weekly repeats", () => {
    for (const id of [76083, 76084, 76085, 76086, 76678])
      expect(QUESTS.some(q => q.quests.includes(id))).toBe(false)
  })

  describe("the quests of who did not finish the event that gave the Cinnabar Spindle", () => {
    const ids = [70802, 70803]
    const viewOf = (weapon: string, finished: number[] = [], active: number[] = []) => {
      const view = questView(
        parseAccount({
          format: "GOOD",
          weapons: [{ key: weapon, level: 1, ascension: 0, refinement: 1 }],
          gi_collections: { quests: { finished, active } },
        }),
      )
      if (!view) throw new Error("no view")
      return view
    }
    const statuses = (view: ReturnType<typeof viewOf>) =>
      ids.map(id => view.rows.find(r => r.info.quests[0] === id)?.status)
    const all: QuestFilters = {
      kind: "world",
      city: [],
      status: [],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: false,
    }
    const itemOf = (view: ReturnType<typeof viewOf>) =>
      questItems(view, all).find(i => i.rows.some(r => r.info.quests[0] === ids[0]))

    it("are to do without the weapon", () => {
      const view = viewOf("DullBlade")
      expect(statuses(view)).toEqual(["todo", "todo"])
      expect(itemOf(view)).toMatchObject({ status: "todo", done: 0, total: 2 })
    })

    it("are missed with it, not counted, and listed under all only", () => {
      const view = viewOf("CinnabarSpindle")
      expect(statuses(view)).toEqual(["missed", "missed"])
      expect(view.kinds.world?.total).toBe((viewOf("DullBlade").kinds.world?.total ?? 0) - 2)
      expect(itemOf(view)).toMatchObject({ status: "missed", done: 0, total: 0 })
      expect(itemOf(view)?.rows.length).toBe(2)
      const status = ["todo", "progress", "done"] as const
      const listed = listedQuests(view, { ...all, status })
      expect(listed.some(r => ids.includes(r.info.quests[0] ?? 0))).toBe(false)
    })

    it("leave the series' progress to the other where one is missed", () => {
      const item = itemOf(viewOf("CinnabarSpindle", [70802]))
      expect(item).toMatchObject({ status: "done", done: 1, total: 1 })
      expect(item?.rows.length).toBe(2)
    })

    it("keep their status once done or under way", () => {
      expect(statuses(viewOf("CinnabarSpindle", [70802], [70803]))).toEqual(["done", "progress"])
    })
  })

  it("leaves a missed quest out of the counts and the status filters, but lists it", () => {
    const of = (finished: number[]) => {
      const view = questView(account({ quests: { finished } }))
      if (!view) throw new Error("no view")
      return view
    }
    const view = of([75148])
    expect(of([]).kinds.world?.done).toBe(0)
    expect(view.kinds.world).toEqual({ done: 1, total: (of([]).kinds.world?.total ?? 0) - 1 })
    expect(of([75148, 75169]).kinds.world).toEqual({ done: 2, total: of([]).kinds.world?.total })
    const listed = (status: QuestFilters["status"]) =>
      listedQuests(view, {
        kind: "world",
        city: [],
        status,
        query: "",
        onlyChosen: false,
        onlyOwned: false,
        peekAll: false,
      }).some(r => r.info.quests[0] === 75169)
    expect(listed([])).toBe(true)
    expect(listed(["todo", "progress", "done"])).toBe(false)
  })

  it("lists any of the picked cities in any of the picked statuses", () => {
    const view = questView(account({ quests: { finished: act.quests } }))
    if (!view) throw new Error("no view")
    const listed = (filters: Partial<QuestFilters>) =>
      listedQuests(view, {
        kind: "all",
        city: [],
        status: [],
        query: "",
        onlyChosen: false,
        onlyOwned: false,
        peekAll: false,
        ...filters,
      })
    const city = [1, "other"] as const
    const inCities = view.rows.filter(r => r.info.city === 1 || r.info.city === undefined)
    expect(listed({ city })).toEqual(inCities)
    const status = ["progress", "done"] as const
    const begun = view.rows.filter(r =>
      ["progress", "done"].includes((r.chosen ?? r.status) as string),
    )
    expect(begun.length).toBeGreaterThan(0)
    expect(listed({ status })).toEqual(begun)
    expect(listed({ city, status })).toEqual(inCities.filter(r => begun.includes(r)))
  })

  it("lists a choice once under several statuses, by its own", () => {
    const taken = QUESTS.find(q => q.choice)
    if (!taken) throw new Error("the bundled table has no choice")
    const view = questView(account({ quests: { finished: taken.quests } }))
    if (!view) throw new Error("no view")
    const choices = (status: QuestFilters["status"]) =>
      questItems(view, {
        kind: "world",
        city: [],
        status,
        query: "",
        onlyChosen: false,
        onlyOwned: false,
        peekAll: false,
      }).filter(i => i.choice && i.rows.some(r => r.info === taken))
    expect(choices(["todo", "progress"])).toEqual([])
    expect(choices(["todo", "done"])).toHaveLength(1)
    expect(choices(["todo", "done"])[0]?.status).toBe("done")
  })

  it("needs Sandrone for her tea parties", () => {
    const tea = QUESTS.filter(q => q.series === QUESTS.find(t => t.quests[0] === 70114)?.series)
    expect(tea.length).toBe(16)
    for (const q of tea) expect(q.needs).toEqual({ characters: ["Sandrone"] })
  })

  describe("the ticks", () => {
    const none: QuestFilters = {
      kind: "world",
      city: [],
      status: [],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: false,
    }
    const listed = (collections: object, filters: Partial<QuestFilters>, characters: string[]) => {
      const view = questView(
        parseAccount({
          format: "GOOD",
          characters: characters.map(key => ({ key, level: 90 })),
          gi_collections: collections,
        }),
      )
      if (!view) throw new Error("no view")
      return listedQuests(view, { ...none, ...filters }).map(r => r.info.quests[0])
    }

    it("leave out a choice's quests not taken once one is done", () => {
      const [taken, other] = QUESTS.filter(
        q => q.choice && q.choice === QUESTS.find(c => c.choice)?.choice,
      )
      if (!taken || !other) throw new Error("the bundled table has no choice")
      const ids = [taken.quests[0], other.quests[0]]
      const of = (finished: number[], onlyChosen: boolean) =>
        listed({ quests: { finished } }, { onlyChosen }, []).filter(id => ids.includes(id))
      expect(of(taken.quests, true)).toEqual([taken.quests[0]])
      expect(of(taken.quests, false)).toEqual(ids)
      expect(of([], true)).toEqual(ids)
    })

    it("leave out what needs characters the account has not got, unless done", () => {
      const tea = [70114, 73356]
      const of = (finished: number[], characters: string[]) =>
        listed({ quests: { finished } }, { onlyOwned: true }, characters).filter(id =>
          tea.includes(id ?? 0),
        )
      expect(of([], ["Amber"])).toEqual([])
      expect(of([70114], ["Amber"])).toEqual([70114])
      expect(of([], ["Sandrone"])).toEqual(tea)
      // No characters in the snapshot: nothing is known to be missing.
      expect(of([], [])).toEqual(tea)
      expect(
        listed({ quests: { finished: [] } }, {}, ["Amber"]).filter(id => tea.includes(id ?? 0)),
      ).toEqual(tea)
    })

    it("count what they leave out", () => {
      const view = questView(
        parseAccount({
          format: "GOOD",
          characters: [{ key: "Amber", level: 1 }],
          gi_collections: { quests: { finished: [] } },
        }),
      )
      if (!view) throw new Error("no view")
      const shown = listedQuests(view, { ...none, onlyOwned: true }).length
      expect(shown).toBeLessThan(listedQuests(view, none).length)
      expect(view.kinds.world?.total).toBe(
        questView(account({ quests: { finished: [] } }))?.kinds.world?.total,
      )
    })
  })
})
