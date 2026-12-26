// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { zh } from "@/i18n/zh"
import { parseProgress, type WishProgress, type WishWait } from "@/lib/backend/wishes"
import { ReadingDetail } from "./ReadProgress"
import { readLines } from "./readNotice"

const NOW = Date.UTC(2026, 0, 1)

const progress = (wait: WishWait | null): WishProgress => ({
  uid: 100000001,
  banners: [
    { banner: 301, added: 0, page: 2, done: true },
    { banner: 2000, added: 0, page: 1, done: false },
  ],
  wait,
})

const shown = (wait: WishWait | null) =>
  renderToStaticMarkup(<ReadingDetail progress={progress(wait)} />).replace(/<[^>]*>/g, "")

afterEach(() => {
  vi.useRealTimers()
})

describe("a read under way", () => {
  it("says its page, what it waits for, and offers Cancel", () => {
    vi.useFakeTimers({ now: NOW })
    const { autoRead, notice, ugcPools } = zh.wishes
    const page = notice.readingPage(ugcPools.event, 2)
    expect(shown(null)).toBe(page + autoRead.cancel)
    expect(shown({ kind: "slow" })).toBe(page + autoRead.slow + autoRead.cancel)
    expect(shown({ kind: "retry", retry: 2, of: 3, until: NOW + 14_200 })).toBe(
      page + autoRead.retry(15, 2, 3) + autoRead.cancel,
    )
    expect(shown({ kind: "start", until: NOW + 31_500 })).toBe(autoRead.start(32) + autoRead.cancel)
    // The event that the retry is sent may come a moment late.
    expect(shown({ kind: "retry", retry: 2, of: 3, until: NOW - 50 })).toContain(
      autoRead.retry(1, 2, 3),
    )
  })

  it("takes the wait from the backend's event, and none from anything else", () => {
    const retry = { kind: "retry", retry: 1, of: 3, until: NOW }
    const start = { kind: "start", until: NOW }
    for (const wait of [null, { kind: "slow" }, retry, start]) {
      expect(parseProgress(progress(wait as WishWait | null))?.wait).toEqual(wait)
    }
    for (const wait of [
      undefined,
      { kind: "other" },
      { kind: "start" },
      { kind: "retry", retry: 1 },
    ]) {
      expect(parseProgress({ ...progress(null), wait })?.wait).toBeNull()
    }
  })
})

describe("a finished read", () => {
  const end = { uid: 100000001, error: null }

  it("explains a missing recent wish only when nothing new was read", () => {
    const { notice, pools } = zh.wishes
    expect(readLines({ ...end, added: [[301, 0]] })).toEqual([
      notice.readDone(0, ""),
      notice.readDelay,
    ])
    expect(readLines({ ...end, added: [[301, 2]] })).toEqual([
      notice.readDone(2, notice.readPart(pools.character, 2)),
    ])
    for (const error of ["busy", "failed", "stopped"] as const) {
      expect(readLines({ ...end, added: [[301, 0]], error })).toEqual([notice.readErrors[error]])
    }
  })
})
