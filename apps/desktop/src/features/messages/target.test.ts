// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { expect, it, vi } from "vitest"
import { parseAccount } from "@/domain/account"
import { parseOpenPage } from "@/lib/backend"
import { parseBatch } from "@/lib/backend/sync"
import { navigate } from "@/lib/route"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { openTarget } from "./target"

vi.mock("@/lib/route", () => ({ navigate: vi.fn(), isPageKey: vi.fn() }))
vi.mock("@/stores/accountStore", () => ({
  useAccountStore: {
    getState: () => ({
      shown: { id: 1 },
      shownAccount: 1,
      group: { token: 1 },
      accounts: [],
      entries: {
        1: {
          status: "ready",
          account: parseAccount({
            artifacts: ["drop", "enhanced", "later"].map(gi_guid => ({
              gi_guid,
              setKey: "Test",
              slotKey: "flower",
              mainStatKey: "hp",
              level: 4,
              rarity: 5,
            })),
          }),
        },
      },
    }),
  },
}))

it("opens the enhanced piece from the clicked batch, even after another drop", () => {
  useLoadoutStore.setState({ uid: 1 })
  const get = useLoadoutStore.getState
  get().changes(
    1,
    parseBatch({
      at: 8,
      changes: [
        { p: ["artifacts", "drop"], a: { rarity: 5 } },
        { p: ["artifacts", "enhanced", "substats"], b: [], a: [{}] },
        { p: ["artifacts", "enhanced", "level"], b: 0, a: 4 },
      ],
    }),
  )
  get().changes(
    1,
    parseBatch({ at: 10, changes: [{ p: ["artifacts", "later"], a: { rarity: 5 } }] }),
  )
  const target = parseOpenPage("loadouts/8@1")
  if (!target) throw new Error("missing notification target")
  openTarget(target.page, target.account)
  expect(navigate).toHaveBeenCalledWith("loadouts")
  expect(get().view).toBe("radar")
  expect(get().focus?.item === "enhanced").toBe(true)
  openTarget("loadouts/8", 2)
  expect(get().focus).toBeUndefined()
  get().clear()
  openTarget(target.page, target.account)
  expect(get().focus).toBeUndefined()
})
