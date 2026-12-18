// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it } from "vitest"
import { useAchievementListStore } from "./achievementListStore"
import { useAnecdoteListStore } from "./anecdoteListStore"
import { useArtifactListStore } from "./artifactListStore"
import { useCharacterListStore } from "./characterListStore"
import { useCookingListStore } from "./cookingListStore"
import { useFishingListStore } from "./fishingListStore"
import { useFurnishingCodexStore } from "./furnishingCodexStore"
import { useMaterialListStore } from "./materialListStore"
import { useQuestListStore } from "./questListStore"
import { useRealmListStore } from "./realmListStore"
import { useWeaponListStore } from "./weaponListStore"
import { useWishViewsStore } from "./wishViewsStore"

/** Clearing the filters puts them and the search back, and leaves the sort, view and settings. */
describe("clearing a list's filters", () => {
  it("leaves the characters' and weapons' sort and view", () => {
    const characters = useCharacterListStore
    characters.setState({ element: "pyro", query: "x", sort: "rarity", view: "list" })
    characters.getState().reset()
    expect(characters.getState()).toMatchObject({
      element: null,
      query: "",
      sort: "rarity",
      view: "list",
    })
    const weapons = useWeaponListStore
    weapons.setState({
      type: "bow",
      onlyEquipped: true,
      onlyUnleveled: true,
      query: "x",
      sort: "level",
      desc: false,
      view: "table",
    })
    weapons.getState().reset()
    expect(weapons.getState()).toMatchObject({
      type: null,
      onlyEquipped: false,
      onlyFree: false,
      onlyUnleveled: false,
      query: "",
      sort: "level",
      desc: false,
      view: "table",
    })
  })

  it("keeps at most one of the weapons' and artifacts' equipped filters", () => {
    for (const store of [useWeaponListStore, useArtifactListStore]) {
      store.getState().setOnlyFree(true)
      store.getState().setOnlyEquipped(true)
      expect(store.getState()).toMatchObject({ onlyEquipped: true, onlyFree: false })
      store.getState().setOnlyFree(true)
      expect(store.getState()).toMatchObject({ onlyEquipped: false, onlyFree: true })
      store.getState().setOnlyFree(false)
      expect(store.getState()).toMatchObject({ onlyEquipped: false, onlyFree: false })
    }
  })

  it("puts the artifacts', materials' and achievements' filters back", () => {
    useArtifactListStore.setState({
      slot: "flower",
      set: "x",
      onlyEquipped: true,
      sort: "substats",
    })
    useArtifactListStore.getState().reset()
    expect(useArtifactListStore.getState()).toMatchObject({
      slot: null,
      set: null,
      onlyEquipped: false,
      onlyFree: false,
      sort: "substats",
    })
    useMaterialListStore.setState({ onlyChanged: true, query: "x", tab: "food" })
    useMaterialListStore.getState().reset()
    expect(useMaterialListStore.getState()).toMatchObject({
      onlyChanged: false,
      query: "",
      tab: "develop",
    })
    const achievements = useAchievementListStore
    achievements.setState({
      goal: 1,
      filter: "done",
      version: "1.0",
      query: "x",
      hiddenShown: true,
      sort: "recent",
    })
    achievements.getState().reset()
    expect(achievements.getState()).toMatchObject({
      goal: null,
      filter: "all",
      version: null,
      query: "",
      hiddenShown: false,
      sort: "recent",
    })
  })

  it("goes back to what is left to do for the anecdotes, and keeps which recipes are shown", () => {
    const anecdotes = useAnecdoteListStore
    anecdotes.setState({ onlyTodo: false, onlyHidden: true, area: 1, character: "x", query: "x" })
    anecdotes.getState().reset()
    expect(anecdotes.getState()).toMatchObject({
      onlyTodo: true,
      onlyHidden: false,
      area: null,
      character: null,
      query: "",
    })
    const cooking = useCookingListStore
    const shown = { ended: false, otherServer: true }
    cooking.getState().setFilters({ type: ["attack", "heal"], status: ["mastered"] })
    cooking.setState({ rarity: [5, 4], special: ["any"], query: "x", shown })
    cooking.getState().reset()
    expect(cooking.getState()).toMatchObject({
      type: [],
      status: [],
      rarity: [],
      special: [],
      query: "",
      shown,
    })
  })

  it("clears the furnishing sets and the spincrystals apart", () => {
    const realm = useRealmListStore
    realm.setState({
      view: "furnishings",
      sets: "claimable",
      query: "a",
      onlyShort: false,
      place: ["indoor"],
      getting: ["craft", "buy"],
      open: 3,
      area: 2,
      filter: ["bag", "none"],
      crystalQuery: "b",
    })
    realm.getState().resetSets()
    expect(realm.getState()).toMatchObject({
      view: "furnishings",
      sets: "all",
      query: "",
      onlyShort: true,
      place: [],
      getting: [],
      open: 3,
      area: 2,
      filter: ["bag", "none"],
      crystalQuery: "b",
    })
    realm.getState().resetCrystals()
    expect(realm.getState()).toMatchObject({ area: null, filter: [], crystalQuery: "" })
  })

  it("puts the furnishing archive's filters back and keeps the sort", () => {
    const codex = useFurnishingCodexStore
    const sort = { key: "have", desc: true } as const
    codex.setState({ category: "x", place: "indoor", rarity: [4, 5], query: "x", sort })
    codex.getState().setFilters({ origin: ["tubby"], blueprint: ["none"] })
    codex.getState().reset()
    expect(codex.getState()).toMatchObject({
      category: null,
      place: "all",
      rarity: [],
      origin: [],
      blueprint: [],
      query: "",
      sort,
    })
  })

  it("puts the fishing exchange's filter and search back", () => {
    useFishingListStore.setState({
      region: "any",
      filter: ["todo", "ready"],
      query: "x",
      sort: { key: "name", desc: true },
    })
    useFishingListStore.getState().reset()
    expect(useFishingListStore.getState()).toMatchObject({
      region: null,
      filter: [],
      query: "",
      sort: { key: "name", desc: true },
    })
  })

  it("puts the quests' filters and ticks back and keeps the sort, summaries and open series", () => {
    const quests = useQuestListStore
    const sort = { key: "status", desc: true } as const
    quests.setState({ kind: "world", city: [3, "other"], status: ["todo"], query: "x", sort })
    quests.getState().setOnlyChosen(true)
    quests.getState().setOnlyOwned(true)
    quests.getState().setPeekAll(true)
    quests.getState().toggle("archon:x")
    quests.getState().reset()
    expect(quests.getState()).toMatchObject({
      kind: "all",
      city: [],
      status: [],
      query: "",
      onlyChosen: false,
      onlyOwned: false,
      peekAll: true,
      sort,
    })
    expect([...quests.getState().open]).toEqual(["archon:x"])
    quests.getState().setPeekAll(false)
  })

  it("clears each wish view on its own, the sorts kept", () => {
    const wishes = useWishViewsStore
    wishes.setState({
      bannerFilter: "weapon",
      onlyPulled: true,
      historyKind: "weapons",
      historyStar: "4",
      historySort: "count",
      historyQuery: "a",
      ranks: new Set([3]),
      query: "b",
    })
    wishes.getState().resetBanners()
    expect(wishes.getState()).toMatchObject({
      bannerFilter: "all",
      onlyPulled: false,
      historyQuery: "a",
    })
    wishes.getState().resetHistory()
    expect(wishes.getState()).toMatchObject({
      historyKind: "characters",
      historyStar: "5",
      historySort: "count",
      historyQuery: "",
      query: "b",
    })
    wishes.getState().resetRecords()
    expect([...wishes.getState().ranks]).toEqual([5, 4, 0])
    expect(wishes.getState().query).toBe("")
  })
})
