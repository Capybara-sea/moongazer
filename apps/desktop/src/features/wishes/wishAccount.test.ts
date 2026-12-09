// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { describe, expect, it, vi } from "vitest"
import { isShownWishArchive } from "./wishAccount"

vi.mock("@/stores/appearanceStore", () => ({ useAppearanceStore: vi.fn() }))

const A = 100000001
const B = 100000002
const C = 100000003
const groupB = { uid: B, token: 21 }
const groupC = { uid: C, token: 32 }
const uids = [A, B]

describe("the archive that can be confirmed for deletion", () => {
  it("accepts a no-snapshot archive or the visible fallback of a UID-less snapshot", () => {
    const offline = { group: null, shownAccount: null, shown: null }
    expect(isShownWishArchive(offline, uids, A, null)).toBe(true)
    expect(isShownWishArchive(offline, uids, B, null)).toBe(false)
    // The account store can remember the group of the last snapshot after it is removed.
    expect(isShownWishArchive({ ...offline, shownAccount: groupB.token }, uids, A, null)).toBe(true)
    const fallback = { group: groupB, shownAccount: groupB.token, shown: { uid: null } }
    expect(isShownWishArchive(fallback, uids, A, groupB.token)).toBe(true)
    expect(isShownWishArchive(fallback, [B], A, groupB.token)).toBe(false)
    expect(isShownWishArchive({ ...fallback, shown: { uid: B } }, uids, A, groupB.token)).toBe(
      false,
    )
  })

  it("refuses a switch both while it is loading and after it shows the same fallback", () => {
    const switching = { group: groupC, shownAccount: groupB.token, shown: { uid: null } }
    expect(isShownWishArchive(switching, uids, A, groupB.token)).toBe(false)
    expect(isShownWishArchive(switching, uids, A, groupC.token)).toBe(false)
    const switched = { ...switching, shownAccount: groupC.token }
    expect(isShownWishArchive(switched, uids, A, groupB.token)).toBe(false)
    expect(isShownWishArchive(switched, uids, A, groupC.token)).toBe(true)
  })
})
