// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchNotices } from "@/lib/backend/notices"
import { NOTICE_REFRESH, useNoticeStore } from "./noticeStore"

vi.mock("@/lib/backend/notices", async importOriginal => ({
  ...(await importOriginal<object>()),
  cachedNotices: vi.fn(async () => ({ notices: [], fetchedAt: null, failed: false })),
  fetchNotices: vi.fn(async () => ({ notices: [], fetchedAt: Date.now(), failed: false })),
}))

const NOW = Date.UTC(2026, 11, 18, 12 - 8)

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  vi.mocked(fetchNotices).mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

/** The store as left by a read of the Chinese board `age` ago. */
function readAgo(age: number) {
  useNoticeStore.setState({
    region: "cn_gf01",
    notices: [],
    fetchedAt: NOW - age,
    failed: false,
  })
}

describe("notice refresh", () => {
  it("reads again on the timer's tick, though the last read ended a moment after it started", async () => {
    readAgo(NOTICE_REFRESH - 5_000)
    await useNoticeStore.getState().load("cn_gf01")
    expect(fetchNotices).toHaveBeenCalledTimes(1)
  })

  it("keeps a read made lately", async () => {
    readAgo(10 * 60_000)
    await useNoticeStore.getState().load("cn_gf01")
    expect(fetchNotices).not.toHaveBeenCalled()
  })
})
