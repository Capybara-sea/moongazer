// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { invoke } from "@tauri-apps/api/core"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { itemName, scanNames } from "@/domain/gameCatalog"
import { bannerStats, gameRows, gearMaxLevel } from "@/domain/gameProfiles"
import { text } from "@/i18n"
import { readGameScreen } from "@/lib/backend/gameScan"
import { type GameProfile, parseGameFile } from "@/lib/backend/games"
import { useGameStore } from "@/stores/gameStore"
import { GameImport } from "./GameImport"
import { GamePage } from "./GamePage"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
vi.mock("@/stores/appearanceStore", () => ({ useAppearanceStore: () => true }))
vi.mock("@/lib/platform", () => ({ WINDOWS: true }))
const route = vi.hoisted(() => ({ page: "zzz", param: "gear" }))
vi.mock("@/lib/route", () => ({ useRoute: () => route, navigate: vi.fn() }))
vi.mock("@/stores/gameStore", async importOriginal => {
  const { useGameStore: store } = await importOriginal<typeof import("@/stores/gameStore")>()
  function current<T>(select: (state: ReturnType<typeof store.getState>) => T) {
    return select(store.getState())
  }
  return { useGameStore: Object.assign(current, store) }
})
afterEach(() => {
  vi.resetAllMocks()
  useGameStore.setState(useGameStore.getInitialState(), true)
})

const t = text.games
const scan = {
  ticket: 1,
  series: false,
  accounts: [
    {
      screen: true,
      uid: null,
      characters: 0,
      weapons: 0,
      gear: 16,
      below15: 15,
      pulls: 0,
      fullDiscs: false,
    },
  ],
}

it("shows Windows scan controls for each supported page before the first import", () => {
  for (const game of ["hsr", "zzz"] as const) {
    route.page = game
    for (const view of ["characters", "weapons", "gear", "pulls"]) {
      route.param = view
      const html = renderToStaticMarkup(<GamePage game={game} />)
      const discs = game === "zzz" && view === "gear"
      expect(html.includes(t.startDiscs)).toBe(discs)
      expect(html.includes(t.readScreen)).toBe(!discs && view !== "pulls")
    }
  }
})

it("requires manual confirmation of Drive Discs and shows the non-max count", async () => {
  const store = useGameStore.getState()
  vi.mocked(invoke).mockResolvedValueOnce(true).mockResolvedValueOnce(scan)
  await store.scanDiscs()
  const file = useGameStore.getState().zzz.preview
  if (!file) throw new Error("missing scan preview")
  const html = renderToStaticMarkup(<GameImport game="zzz" file={file} />)
  expect(html.includes(t.watch)).toBe(false)
  expect(html.includes(t.replaceRanks) && html.includes(`${t.below15} 15`)).toBe(true)
  await store.save("zzz", 0, 1, true)
  expect(vi.mocked(invoke).mock.calls.map(c => c[0])).toEqual([
    "open_disc_scanner",
    "latest_disc_scan",
  ])
  expect(useGameStore.getState().zzz.preview === file).toBe(true)
  expect(useGameStore.getState().hsr.preview === undefined).toBe(true)
})

it("handles cancellation and incomplete scans without overwriting the inventory", async () => {
  const store = useGameStore.getState()
  vi.mocked(invoke).mockResolvedValueOnce(false)
  await store.scanDiscs()
  expect(vi.mocked(invoke).mock.calls.length).toBe(1)
  vi.mocked(invoke).mockResolvedValueOnce(true).mockRejectedValueOnce({ kind: "incompleteScan" })
  await store.scanDiscs()
  const state = useGameStore.getState().zzz
  expect(state.error === t.incompleteScan && !state.scanning && !state.busy).toBe(true)
  expect(state.profiles === store.zzz.profiles && !state.preview).toBe(true)
  expect(() =>
    parseGameFile({ ...scan, accounts: [{ ...scan.accounts[0], screen: undefined }] }),
  ).toThrow("unexpected game file")
})

it("stops a running scan and releases the controls without a preview", async () => {
  const store = useGameStore.getState()
  let finish: () => void
  const running = new Promise<null>(resolve => {
    finish = () => resolve(null)
  })
  vi.mocked(invoke)
    .mockResolvedValueOnce(true)
    .mockReturnValueOnce(running)
    .mockImplementationOnce(async () => finish())
  const pending = store.scanDiscs()
  await vi.waitFor(() => expect(useGameStore.getState().zzz.scanning).toBe(true))
  await store.cancelDiscs()
  await pending
  const { busy, scanning, preview, error } = useGameStore.getState().zzz
  expect(!busy && !scanning && !preview && !error).toBe(true)
  expect(vi.mocked(invoke).mock.calls.map(c => c[0])).toEqual([
    "open_disc_scanner",
    "latest_disc_scan",
    "cancel_disc_scan",
  ])
})

it("shows each reviewed item's artwork and rarity even on another scan tab", () => {
  const store = useGameStore.getState()
  route.page = "hsr"
  route.param = "characters"
  store.update("hsr", {
    items: [
      { rowId: "a", kind: "characters", key: "1001", level: 1 },
      { rowId: "b", kind: "weapons", key: "20000", level: 1 },
      {
        rowId: "c",
        kind: "gear",
        key: "301",
        level: 2,
        rarity: 5,
        slot: "LinkRope",
        main: "hp",
        stats: [],
      },
    ],
  })
  const html = renderToStaticMarkup(<GamePage game="hsr" />)
  for (const stem of ["Nanoka_avatar_1001", "Nanoka_cone_20000", "Nanoka_relic_301_6"]) {
    expect(html.includes(stem)).toBe(true)
  }
  expect(html.includes("5★") && html.includes(t.hsrSlots.LinkRope)).toBe(true)
})

it("keeps reviewed items on save cancellation and clears only the exported game", async () => {
  const store = useGameStore.getState()
  for (const game of ["hsr", "zzz"] as const) {
    store.update(game, { items: [{ rowId: "a", kind: "characters", key: "1", level: 1 }] })
  }
  const file = {
    ...scan,
    accounts: [{ ...scan.accounts[0], characters: 1, gear: 0, below15: 0 }],
  }
  vi.mocked(invoke).mockResolvedValueOnce(null).mockResolvedValueOnce(file)
  await store.exportScan("hsr")
  expect(useGameStore.getState().hsr.items.length).toBe(1)
  await store.exportScan("hsr")
  const { hsr, zzz } = useGameStore.getState()
  expect(hsr.items.length).toBe(0)
  expect(hsr.preview?.accounts[0]?.characters).toBe(1)
  expect(zzz.items.length).toBe(1)
  expect(zzz.preview === undefined).toBe(true)
})

it("keeps actual values and unknown owners separate from ZOOD roll counts", () => {
  const name = itemName("zzz", "sets", "WoodpeckerElectro")
  const profile: GameProfile = {
    uid: 1,
    inventoryAt: 1,
    pullsAt: null,
    pulls: [],
    inventory: {
      characters: [{ key: "1011", level: 25, rank: null, ascension: null, skills: {} }],
      weapons: [
        {
          key: "LunarPleniluna",
          owner: "Anby",
          level: 20,
          locked: false,
          ownerUnknown: false,
          rank: null,
          ascension: null,
        },
      ],
      gear: [0, 8, 15].map(level => ({
        level,
        set: name,
        rarity: "S",
        slot: "1",
        main: "hp",
        mainValue: 100,
        stats: [{ key: "atk_", value: 3 }],
        locked: false,
        owner: null,
        ownerUnknown: true,
      })),
      jade: null,
      shards: null,
      materialTypes: null,
      team: [],
      fullDiscs: false,
    },
  }
  const character = gameRows("zzz", profile, "characters")[0]
  expect(character?.details.includes(itemName("zzz", "weapons", "LunarPleniluna"))).toBe(true)
  expect(character?.details.some(d => d.includes("0/6"))).toBe(false)
  const rows = gameRows("zzz", profile, "gear")
  expect(
    rows.every(
      r =>
        r.title === name &&
        r.details.includes(t.ownerUnknown) &&
        r.details.some(d => d.endsWith("3%")),
    ),
  ).toBe(true)
  route.page = "zzz"
  route.param = "gear"
  useGameStore.getState().update("zzz", { profiles: [profile], filters: { gearLevel: "lower" } })
  const html = renderToStaticMarkup(<GamePage game="zzz" />)
  expect(html.includes("+0") && html.includes("+8") && !html.includes("+15")).toBe(true)
  expect(html.includes(t.rolls)).toBe(false)
  expect(gearMaxLevel("zzz", "A")).toBe(12)
  expect(gearMaxLevel("hsr", "5★")).toBe(15)
})

it("offers numeric catalog keys once and rejects malformed OCR data", async () => {
  for (const game of ["hsr", "zzz"] as const) {
    const names = scanNames(game, "characters")
    expect(names.length > 0 && names.every(([key]) => /^\d+$/.test(key))).toBe(true)
    vi.mocked(invoke).mockResolvedValueOnce({ key: null, level: 1, stats: [["hp", "1"]] })
    await expect(readGameScreen(game, names, [])).rejects.toThrow("unexpected game screen")
  }
})

it("separates banners and leaves counters uncertain for unknown records", () => {
  for (const game of ["hsr", "zzz"] as const) {
    const top = game === "hsr" ? 5 : 4
    const pulls = [top - 1, top - 1, top, top - 1, top, null].map((rank, i) => ({
      rank,
      id: String(6 - i),
      banner: i === 1 ? "2" : i === 5 ? "3" : "1",
      time: 1000,
      item: "missing",
    }))
    const groups = bannerStats(game, pulls)
    expect(groups.size).toBe(3)
    expect(groups.get("1")?.since).toBe(1)
    expect(groups.get("1")?.count).toBe(2)
    expect(groups.get("2")?.count).toBe(0)
    expect(groups.get("3")?.uncertain).toBe(true)
  }
})
