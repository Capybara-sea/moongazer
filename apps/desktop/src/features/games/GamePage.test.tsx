// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { invoke } from "@tauri-apps/api/core"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { itemName } from "@/domain/gameCatalog"
import { gameRows, gameViews } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import { type Game, type GameProfile, gameProfiles } from "@/lib/backend/games"
import { useGameStore } from "@/stores/gameStore"
import { discCard } from "./discCard"
import { GamePage } from "./GamePage"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
vi.mock("@/lib/platform", () => ({ WINDOWS: true }))
vi.mock("@/stores/appearanceStore", () => ({ useAppearanceStore: () => true }))
// Zustand's server snapshot is the empty initial state. Render the same store
// the test populated, including the profile, list filters and sync status.
vi.mock("@/stores/gameStore", async importOriginal => {
  const { useGameStore: store } = await importOriginal<typeof import("@/stores/gameStore")>()
  function current<T>(select: (state: ReturnType<typeof store.getState>) => T) {
    return select(store.getState())
  }
  return { useGameStore: Object.assign(current, store) }
})
const route = vi.hoisted(() => ({ page: "hsr", param: "overview" }))
vi.mock("@/lib/route", () => ({ useRoute: () => route, navigate: vi.fn() }))

function sample(game: Game): GameProfile {
  const hsr = game === "hsr"
  const key = hsr ? "1001" : "Anby"
  return {
    uid: 1,
    inventoryAt: 1000,
    pullsAt: 2000,
    inventory: {
      characters: [{ key, level: 10, rank: 2, ascension: 1, skills: { basic: 3 } }],
      weapons: [
        {
          key: hsr ? "20000" : "LunarPleniluna",
          level: 10,
          rank: 2,
          ascension: 1,
          owner: key,
          ownerUnknown: false,
          locked: true,
        },
      ],
      gear: [
        {
          set: hsr ? "101" : "WoodpeckerElectro",
          slot: hsr ? "Head" : "6",
          level: 15,
          rarity: hsr ? "5" : "S",
          owner: key,
          ownerUnknown: false,
          locked: false,
          main: "hp",
          mainValue: null,
          stats: [{ key: "atk", value: 3 }],
        },
      ],
      jade: null,
      shards: null,
      materialTypes: null,
      fullDiscs: false,
      team: hsr ? [] : [{ key, stats: { "111": 123, "201": 1460, "305": 120 } }],
    },
    pulls: [
      { id: "1", time: 1000, item: hsr ? "1001" : "1011", banner: hsr ? "11" : "2", rank: null },
    ],
  }
}

for (const game of ["hsr", "zzz"] as const) {
  it(`shows the five ${game} views with a shared inventory and UIGF name lookup`, () => {
    const profile = sample(game)
    const character = gameRows(game, profile, "characters")[0]
    const weapon = gameRows(game, profile, "weapons")[0]
    expect(character?.details.some(d => d.endsWith("1/6"))).toBe(true)
    expect(character?.details.includes(`${text.games[game].skills.basic} 3`)).toBe(true)
    expect(character?.details.some(d => d === weapon?.title)).toBe(true)
    expect(weapon?.details.some(d => d === character?.title)).toBe(true)
    expect(gameRows(game, profile, "pulls")[0]?.title === character?.title).toBe(true)
    useGameStore.getState().update(game, { profiles: [profile], loaded: true })
    route.page = game
    for (const view of gameViews) {
      route.param = view
      const html = renderToStaticMarkup(<GamePage game={game} />)
      expect(html.includes(text.games[game][view])).toBe(true)
      expect(html.includes(`Nanoka_banner_${game}`)).toBe(view === "overview")
      expect(
        html.includes(game === "hsr" ? "Nanoka_avatar_1001" : "Nanoka_zzz_IconRoleCircle01"),
      ).toBe(true)
      if (view === "characters" || view === "weapons" || view === "gear") {
        expect(html.includes("<article")).toBe(true)
        expect(html.includes(text.views.list)).toBe(true)
        if (view === "gear") {
          expect(
            html.includes(
              game === "hsr" ? "Nanoka_relic_101_1" : "Nanoka_zzz_SuitWoodpeckerElectro",
            ),
          ).toBe(true)
        } else {
          expect(
            html.includes(game === "hsr" ? "Nanoka_cone_20000" : "Nanoka_zzz_Weapon_B_Common_01"),
          ).toBe(true)
        }
      }
      expect(html.includes(text.wishes.exportFile)).toBe(view === "pulls")
      expect(html.includes(text.games.formats)).toBe(view === "overview")
      expect(html.includes(text.games.newest)).toBe(view === "overview")
      expect(html.includes(text.games.discs.title)).toBe(game === "zzz" && view === "gear")
      expect(html.includes(text.games.team)).toBe(game === "zzz" && view === "overview")
      if (game === "zzz" && view === "overview") {
        expect(html.includes("14.6%")).toBe(true)
        expect(html.includes(`${text.games.stats.enerregen} 1.2`)).toBe(true)
      }
      expect(html.includes(text.names.unknown("missing").split("missing")[0] ?? "")).toBe(false)
      expect(html.includes(text.games.empty)).toBe(false)
    }
    expect(itemName(game, "characters", "missing") === text.names.unknown("missing")).toBe(true)
  })
}

it("keeps equipped gear and its owner searchable in both views", () => {
  const profile = sample("zzz")
  const store = useGameStore.getState()
  route.page = "zzz"
  route.param = "gear"
  for (const layout of ["cards", "list"]) {
    store.update("zzz", {
      profiles: [profile],
      loaded: true,
      filters: { gearView: layout, gear: itemName("zzz", "characters", "1011") },
    })
    const page = renderToStaticMarkup(<GamePage game="zzz" />)
    expect(page.includes("<article")).toBe(layout === "cards")
    expect(page.includes("Nanoka_zzz_SuitWoodpeckerElectro")).toBe(true)
    expect(page.includes(text.games.noMatch)).toBe(false)
  }
  store.update("zzz", { filters: { gear: "missing-gear" } })
  const empty = renderToStaticMarkup(<GamePage game="zzz" />)
  expect(empty.includes(text.games.noMatch)).toBe(true)
  expect(empty.includes(text.filters.clear)).toBe(true)
  store.update("zzz", { filters: {} })
})

it("keeps the same discard candidates in both layouts and resolves alias and numeric sets", () => {
  const profile = sample("zzz")
  const source = profile.inventory.gear[0]
  if (!source) throw new Error("missing synthetic gear")
  const piece = { ...source, owner: null, slot: "1", level: 0 }
  const stats = (...keys: string[]) => keys.map(key => ({ key, value: 1 }))
  const weak = { ...piece, set: "FreedomBlues", stats: stats("atk", "def", "pen") }
  const strong = { ...piece, set: "31300", stats: stats("crit_", "crit_dmg_", "atk_", "anomProf") }
  profile.inventory.gear = [weak, strong, strong, { ...weak, locked: true }]
  route.page = "zzz"
  route.param = "gear"
  const store = useGameStore.getState()
  for (const gearView of ["cards", "list"]) {
    store.update("zzz", {
      profiles: [profile],
      filters: { gearView, discVerdict: "low", discAgent: "1091" },
    })
    const html = renderToStaticMarkup(<GamePage game="zzz" />)
    expect(html.includes(text.games.discs.weights)).toBe(true)
    expect(html.includes(text.games.discs.alternatives(2))).toBe(true)
    expect(html.split(text.games.discs.projected).length - 1).toBe(1)
    expect(html.includes(text.games.locked)).toBe(false)
  }
  store.update("zzz", { filters: {} })
})

it("shows the same weighted CRIT estimate on the overlay and list and clears it on change", () => {
  const profile = sample("zzz")
  const first = profile.inventory.gear[0]
  if (!first) throw new Error("missing synthetic gear")
  const gear = [
    {
      ...first,
      slot: "1",
      set: "34300",
      owner: "1601",
      stats: [
        { key: "def_", value: 2 },
        { key: "crit_", value: 2 },
        { key: "crit_dmg_", value: 2 },
        { key: "pen", value: 2 },
      ],
    },
  ]
  profile.inventory.gear = gear
  const row = gameRows("zzz", profile, "gear", "1601")[0]?.rating?.selected
  expect(row?.equivalentCrit).toBe(13.44)
  expect(row?.score).toBe(26.88)
  const focus = {
    view: "disc",
    action: "equipped",
    status: "matched",
    agent: "1601",
    index: 0,
  } as const
  expect(discCard(gear, focus).reference).toBe(text.games.overlayEstimate("13.44", "26.88"))
  expect(discCard(gear, { ...focus, index: undefined, status: "waiting" }).reference).toBe("")
  expect(discCard(gear, { ...focus, agent: undefined }).reference).toBe("")
})

it("resolves numeric capture IDs and keeps unknown Drive Disc stats visible", () => {
  const profile = sample("zzz")
  const { characters, weapons, gear } = profile.inventory
  const agent = characters[0]
  const engine = weapons[0]
  const disc = gear[0]
  if (!agent || !engine || !disc) throw new Error("missing synthetic inventory")
  const agentName = itemName("zzz", "characters", agent.key)
  const engineName = itemName("zzz", "weapons", engine.key)
  const setName = itemName("zzz", "sets", disc.set)
  agent.key = "1011"
  engine.key = "12001"
  engine.owner = agent.key
  disc.set = "31000"
  disc.owner = agent.key
  disc.stats = [{ key: "99999", value: 3 }]
  const row = gameRows("zzz", profile, "characters")[0]
  const drive = gameRows("zzz", profile, "gear")[0]
  expect(row?.title === agentName).toBe(true)
  expect(row?.details.includes(engineName)).toBe(true)
  expect(drive?.title === setName).toBe(true)
  expect(drive?.details.includes(`${text.names.unknown("99999")} ×3`)).toBe(true)
})

it("distinguishes percentage stats from flat values and disc roll counts", () => {
  const hsr = sample("hsr")
  const relic = hsr.inventory.gear[0]
  const zzz = sample("zzz")
  const disc = zzz.inventory.gear[0]
  if (!relic || !disc) throw new Error("missing synthetic equipment")
  const details = (game: Game, profile: GameProfile) =>
    gameRows(game, profile, "gear")[0]?.details ?? []
  const t = text.games
  expect(details("hsr", hsr).includes(`${t.main} ${t.stats.hp}`)).toBe(true)
  relic.slot = "Body"
  relic.stats = [{ key: "CRIT Rate_", value: 5.5 }]
  expect(details("hsr", hsr).includes(`${t.main} ${t.stats.hp}%`)).toBe(true)
  expect(details("hsr", hsr).includes(`${t.stats.critrate} 5.5%`)).toBe(true)
  relic.main = "Outgoing Healing Boost"
  expect(details("hsr", hsr).includes(`${t.main} ${t.stats.outgoinghealingboost}`)).toBe(true)
  disc.main = "pen_"
  disc.stats = [{ key: "pen", value: 2 }]
  expect(details("zzz", zzz).includes(`${t.main} ${t.stats.penratio}`)).toBe(true)
  expect(details("zzz", zzz).includes(`${t.stats.pen} ×2`)).toBe(true)
  disc.main = "pen_ratio_"
  disc.mainValue = 24
  disc.stats = [{ key: "crit_rate_", value: 4.8 }]
  expect(details("zzz", zzz).includes(`${t.main} ${t.stats.penratio} 24%`)).toBe(true)
  expect(details("zzz", zzz).includes(`${t.stats.critrate} 4.8%`)).toBe(true)
})

it("rejects malformed IPC responses without displaying raw input", async () => {
  vi.mocked(invoke).mockResolvedValueOnce([{ ...sample("zzz"), pulls: [{}] }])
  await expect(gameProfiles("zzz")).rejects.toThrow("unexpected game profiles")
})

it("imports into one game and keeps the preview on failure", async () => {
  const store = useGameStore.getState()
  const old = store.hsr.profiles
  const preview = {
    ticket: 1,
    series: false,
    accounts: [
      {
        screen: false,
        below15: 0,
        uid: null,
        characters: 1,
        weapons: 1,
        gear: 1,
        pulls: 0,
        fullDiscs: false,
      },
    ],
  }
  vi.mocked(invoke).mockResolvedValueOnce(preview)
  await store.pick("zzz")
  vi.mocked(invoke).mockRejectedValueOnce({ kind: "invalidUid" })
  await store.save("zzz", 0, 0)
  expect(useGameStore.getState().zzz.error === text.games.invalidUid).toBe(true)
  expect(useGameStore.getState().zzz.preview?.accounts.length).toBe(1)
  vi.mocked(invoke)
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce([sample("zzz")])
  await store.save("zzz", 0, 1)
  expect(useGameStore.getState().zzz.preview === undefined).toBe(true)
  expect(useGameStore.getState().hsr.profiles === old).toBe(true)
})

it("refreshes only after a background import, keeps filters and stops watching", async () => {
  const store = useGameStore.getState()
  const old = sample("zzz")
  store.update("zzz", {
    profiles: [old],
    loaded: true,
    sync: undefined,
    filters: { characters: "demo" },
  })
  const watching = { running: true, uid: 1, phase: "watching", revision: 0 }
  vi.mocked(invoke).mockResolvedValueOnce(watching)
  await store.refreshSync("zzz")
  expect(useGameStore.getState().zzz.profiles[0] === old).toBe(true)
  const next = sample("zzz")
  next.inventory.fullDiscs = true
  next.inventory.gear = []
  vi.mocked(invoke)
    .mockResolvedValueOnce({ ...watching, phase: "updated", revision: 1 })
    .mockResolvedValueOnce([next])
  await store.refreshSync("zzz")
  expect(useGameStore.getState().zzz.profiles[0]?.inventory.gear.length).toBe(0)
  expect(Object.keys(useGameStore.getState().zzz.filters).length).toBe(1)
  vi.mocked(invoke)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...watching, phase: "off", uid: null, revision: 1 })
  await store.stop("zzz")
  expect(useGameStore.getState().zzz.sync?.uid === null).toBe(true)
})

it("enables watching only for the selected native file and reports a mismatched account", async () => {
  const store = useGameStore.getState()
  const preview = {
    ticket: 5,
    series: true,
    accounts: [
      {
        screen: false,
        below15: 0,
        uid: 1,
        characters: 1,
        weapons: 1,
        gear: 0,
        pulls: 0,
        fullDiscs: false,
      },
    ],
  }
  vi.mocked(invoke).mockResolvedValueOnce(preview)
  await store.pick("hsr")
  route.page = "hsr"
  route.param = "overview"
  expect(renderToStaticMarkup(<GamePage game="hsr" />).includes(text.games.watch)).toBe(true)
  const status = { running: true, phase: "watching", uid: 1, revision: 0 }
  vi.mocked(invoke)
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce(status)
    .mockResolvedValueOnce([sample("hsr")])
  await store.save("hsr", 0, 1, true)
  const call = vi.mocked(invoke).mock.calls.at(-3)
  expect(call?.[0]).toBe("import_game_file")
  expect(Object.keys(call?.[1] ?? {}).sort()).toEqual(["game", "index", "ticket", "uid", "watch"])
  expect(useGameStore.getState().hsr.sync?.phase).toBe("watching")
  vi.mocked(invoke).mockResolvedValueOnce({ ...status, phase: "wrongAccount" })
  await store.refreshSync("hsr")
  const html = renderToStaticMarkup(<GamePage game="hsr" />)
  expect(html.includes(text.games.sync.wrongAccount)).toBe(true)
  expect(html.includes(text.games.running)).toBe(true)
  expect(html.includes(text.games.stop)).toBe(true)
})

it("exports all pulls for the selected game regardless of the current filter", async () => {
  const store = useGameStore.getState()
  store.update("hsr", { filters: { banner: "12" } })
  vi.mocked(invoke).mockResolvedValueOnce({ path: "test.json", count: 3 })
  await store.exportHistory("hsr", 1)
  expect(vi.mocked(invoke).mock.calls.at(-1)?.[0]).toBe("export_game_history")
  expect(useGameStore.getState().hsr.message === text.wishes.notice.exported(3, "test.json")).toBe(
    true,
  )
  vi.mocked(invoke).mockResolvedValueOnce(null)
  await store.exportHistory("hsr", 1)
  expect(useGameStore.getState().hsr.message === undefined).toBe(true)
})
