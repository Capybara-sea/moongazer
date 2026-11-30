// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useMemo } from "react"
import { parseAccount } from "@/domain/account"
import { latestKept } from "@/domain/accounts"
import { materialTotals, planCards } from "@/domain/plan"
import { plannerBag } from "@/domain/planner"
import { usePage } from "@/lib/route"
import { useAccountStore, useCurrentAccount } from "@/stores/accountStore"
import { usePlannerStore } from "@/stores/plannerStore"

/**
 * The shown account's plan worked out against its bag: the cards in order,
 * and every card's materials added up. Loads the plan of the account shown;
 * `ready` once it is that account's. No cards till then, or without an
 * account to read. The weekday is left to the page, so it keeps one clock.
 */
const EMPTY_ACCOUNT = parseAccount({})

export function usePlannerCards(preference?: { selected: number | null; fallback?: number }) {
  const current = useCurrentAccount()
  const currentUid = current.snapshot?.uid ?? null
  const uid = preference?.selected ?? currentUid ?? preference?.fallback ?? null
  const group = useAccountStore(s =>
    uid === null ? undefined : s.accounts.find(g => g.uid === uid),
  )
  const snapshot = uid === currentUid ? current.snapshot : group && latestKept(group)
  const entry = useAccountStore(s => (snapshot ? s.entries[snapshot.id] : undefined))
  const offline = preference !== undefined && uid !== null && !snapshot?.hasRaw
  const account = offline ? EMPTY_ACCOUNT : entry?.status === "ready" ? entry.account : undefined
  const page = usePage()
  const active = page === (preference ? "planner" : "overview")
  const storeUid = usePlannerStore(s => s.uid)
  const status = usePlannerStore(s => s.status)
  const plan = usePlannerStore(s => s.plan)
  useEffect(() => {
    if (active && uid !== null) void usePlannerStore.getState().load(uid)
  }, [active, uid])
  const ready = status === "ready" && storeUid === uid && uid !== null
  const failed = status === "failed" && storeUid === uid
  const cards = useMemo(
    () => (account && ready ? planCards(plan, account, plannerBag(account.materials)) : []),
    [account, plan, ready],
  )
  const totals = useMemo(() => materialTotals(cards), [cards])
  return { snapshot, account, uid, currentUid, offline, plan, ready, failed, cards, totals }
}
