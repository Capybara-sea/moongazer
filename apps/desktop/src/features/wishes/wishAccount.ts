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

/** The account the wish history is shown for: the current one, else the first with wishes; with its name. */
export function useWishAccount() {
  const current = useCurrentAccount()
  const wishUids = useWishStore(s => s.wishUids)
  const masked = useAppearanceStore(s => s.maskUid)
  const uid = current.snapshot?.uid ?? wishUids[0] ?? null
  const { group, snapshot, account } = useAccountOf(uid)
  const knownName = useAccountStore(s => group && accountName(s.accounts, s.names, group.token))
  const name = knownName ?? (uid === null ? undefined : `UID ${masked ? maskUid(uid) : uid}`)
  return { uid, name, snapshot, account }
}
