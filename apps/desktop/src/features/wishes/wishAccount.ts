// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { maskUid } from "@/lib/format"
import {
  accountName,
  useAccountOf,
  useAccountStore,
  useCurrentAccount,
} from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useWishStore } from "@/stores/wishStore"

const shownWishUid = (snapshotUid: number | null | undefined, wishUids: readonly number[]) =>
  snapshotUid ?? wishUids[0] ?? null

type AccountContext = {
  group: { token: number } | null
  shownAccount: number | null
  shown: { uid: number | null } | null
}

/** Confirm the archive that is still on screen in the same account context.
 * The group token identifies switches, not the archive: UID-less snapshots
 * can legitimately show a fallback archive belonging to another UID.
 */
export function isShownWishArchive(
  account: AccountContext,
  wishUids: readonly number[],
  uid: number,
  accountToken: number | null,
) {
  return (
    accountToken === (account.group?.token ?? null) &&
    (!account.shown || accountToken === account.shownAccount) &&
    uid === shownWishUid(account.shown?.uid, wishUids)
  )
}

/** The account the wish history is shown for: the current one, else the first with wishes; with its name. */
export function useWishAccount() {
  const current = useCurrentAccount()
  const wishUids = useWishStore(s => s.wishUids)
  const masked = useAppearanceStore(s => s.maskUid)
  const uid = shownWishUid(current.snapshot?.uid, wishUids)
  const { group, snapshot, account } = useAccountOf(uid)
  const knownName = useAccountStore(s => group && accountName(s.accounts, s.names, group.token))
  const name = knownName ?? (uid === null ? undefined : `UID ${masked ? maskUid(uid) : uid}`)
  return { uid, name, snapshot, account }
}
