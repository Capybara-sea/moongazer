// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { beforeEach, describe, expect, it, vi } from "vitest"
import type { UgcRecord } from "@/domain/ugcWishes"
import type { WishRecord } from "@/domain/wishes"
import {
  type ArchiveDeleteResult,
  deleteWishArchive,
  getWishes,
  getWishUids,
  type StoredWishes,
} from "@/lib/backend/wishes"
import { useWishStore, wishArchiveTarget } from "./wishStore"

vi.mock("@/lib/backend/wishes", async load => ({
  ...(await load<object>()),
  deleteWishArchive: vi.fn(),
  getWaitingWishes: vi.fn(async () => ({})),
  getWishes: vi.fn(),
  getWishUids: vi.fn(),
}))

const ordinary: WishRecord = {
  id: "9007199254740993",
  gachaType: 301,
  itemId: 11301,
  rank: 3,
  name: "",
  time: 1,
}
const ugc: UgcRecord = {
  id: "9007199254740995",
  op: 1000,
  itemId: 200001,
  rank: 4,
  name: "",
  time: 2,
}
const A = 100000001
const B = 100000002
const state = useWishStore.getState
const select = () => {
  const target = wishArchiveTarget(state(), A)
  if (!target) throw Error("fixture did not select an archive")
  return target
}
function pending<T>() {
  let done!: (value: T) => void
  const promise = new Promise<T>(resolve => {
    done = resolve
  })
  return { promise, resolve: done }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getWishUids).mockResolvedValue([B])
  useWishStore.setState({
    uid: A,
    records: [ordinary],
    ugc: [ugc],
    wishUids: [A, B],
    readAt: 123,
    status: "ready",
    progress: null,
    deletingUid: null,
    notice: null,
    error: null,
  })
})

describe("deleting the active local wish archive", () => {
  it("only captures an eligible archive; opening and cancelling it writes nothing", () => {
    expect(wishArchiveTarget(state(), B)).toBeNull()
    expect(select()).toMatchObject({ uid: A, records: [ordinary], ugc: [ugc] })
    useWishStore.setState({ records: [] })
    expect(select().ugc).toEqual([ugc]) // A Miliastra-only archive is still an archive.
    useWishStore.setState({ ugc: [] })
    expect(wishArchiveTarget(state(), A)).toBeNull()
    expect(deleteWishArchive).not.toHaveBeenCalled()
  })

  it("leaves wishes without a record out of the confirmed IDs", async () => {
    vi.mocked(deleteWishArchive).mockResolvedValue("deleted")
    useWishStore.setState({ records: [ordinary, { ...ordinary, id: "live:301:2:0", live: true }] })
    expect(await state().deleteArchive(select())).toBe("deleted")
    expect(deleteWishArchive).toHaveBeenCalledWith(A, [ordinary.id], [ugc.id])
  })

  it("refuses an account switch or even an equal-count reload after the prompt opened", async () => {
    const target = select()
    useWishStore.setState({ uid: B })
    expect(await state().deleteArchive(target)).toBe("changed")
    useWishStore.setState({ uid: A, records: [{ ...ordinary, id: "9007199254740994" }] })
    expect(await state().deleteArchive(target)).toBe("changed")
    expect(deleteWishArchive).not.toHaveBeenCalled()
  })

  it("keeps exact decimal IDs, rejects double submission, clears only the confirmed archive", async () => {
    const wait = pending<ArchiveDeleteResult>()
    vi.mocked(deleteWishArchive).mockReturnValue(wait.promise)
    const target = select()
    const result = state().deleteArchive(target)
    expect(await state().deleteArchive(target)).toBe("reading")
    expect(deleteWishArchive).toHaveBeenCalledTimes(1)
    expect(deleteWishArchive).toHaveBeenCalledWith(A, [ordinary.id], [ugc.id])
    expect(state().records).toEqual([ordinary])
    wait.resolve("deleted")
    expect(await result).toBe("deleted")
    expect(state()).toMatchObject({
      uid: A,
      records: [],
      ugc: [],
      readAt: null,
      wishUids: [B],
      deletingUid: null,
      status: "ready",
    })
  })

  it("doesn't clear the newly selected UID while the first one's delete is in flight", async () => {
    const wait = pending<ArchiveDeleteResult>()
    vi.mocked(deleteWishArchive).mockReturnValue(wait.promise)
    const result = state().deleteArchive(select())
    useWishStore.setState({ uid: B, records: [{ ...ordinary, id: "42" }], readAt: 8 })
    wait.resolve("deleted")
    await result
    expect(state()).toMatchObject({ uid: B, records: [{ id: "42" }], ugc: [ugc], readAt: 8 })
  })

  it("leaves records untouched on busy, an error, or a read that just started", async () => {
    const target = select()
    vi.mocked(deleteWishArchive)
      .mockResolvedValueOnce("reading")
      .mockRejectedValueOnce(new Error("IO"))
    expect(await state().deleteArchive(target)).toBe("reading")
    await expect(state().deleteArchive(target)).rejects.toThrow("IO")
    useWishStore.setState({ progress: { uid: 0, banners: [], wait: null } })
    expect(await state().deleteArchive(target)).toBe("reading")
    expect(deleteWishArchive).toHaveBeenCalledTimes(2)
    expect(state()).toMatchObject({
      records: [ordinary],
      ugc: [ugc],
      readAt: 123,
      wishUids: [A, B],
      deletingUid: null,
    })
  })

  it("discards stale record and UID list responses that started before the commit", async () => {
    const records = pending<StoredWishes>()
    const uids = pending<number[]>()
    vi.mocked(getWishes).mockReturnValueOnce(records.promise)
    vi.mocked(getWishUids).mockReturnValueOnce(uids.promise)
    vi.mocked(deleteWishArchive).mockResolvedValue("deleted")
    const before = [state().load(A, true), state().refreshUids()]
    await state().deleteArchive(select())
    records.resolve({ records: [ordinary], ugc: [ugc], readAt: 123 })
    uids.resolve([A, B])
    await Promise.all(before)
    expect(state()).toMatchObject({ records: [], ugc: [], readAt: null, wishUids: [B] })
  })

  it("reloads an externally changed archive rather than deleting it", async () => {
    vi.mocked(deleteWishArchive).mockResolvedValue("changed")
    vi.mocked(getWishes).mockResolvedValue({ records: [], ugc: [ugc], readAt: 124 })
    vi.mocked(getWishUids).mockResolvedValue([A, B])
    expect(await state().deleteArchive(select())).toBe("changed")
    expect(state()).toMatchObject({ uid: A, ugc: [ugc], readAt: 124, wishUids: [A, B] })
    expect(getWishes).toHaveBeenCalledWith(A)
  })
})
