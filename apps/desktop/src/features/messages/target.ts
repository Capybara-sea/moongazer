// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { changedArtifacts } from "@/domain/loadouts/radar"
import { isPageKey, navigate } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"
import { useLoadoutStore } from "@/stores/loadoutStore"

/**
 * Opens what a message or notification is about: a page, or the auto sync
 * panel; for a reminder of another account still saved, on that account.
 */
export function openTarget(target: string, account?: number) {
  const store = useAccountStore.getState()
  if (account !== undefined && account !== store.group?.token) {
    if (store.accounts.some(group => group.token === account)) store.selectAccount(account)
  }
  if (target === "loadouts" || /^loadouts\/\d+$/.test(target)) {
    const { filter, recent } = useLoadoutStore.getState()
    const at = Number(target.split("/")[1])
    const entry = store.shown && store.entries[store.shown.id]
    const inventory =
      entry?.status === "ready" && (!account || account === store.shownAccount)
        ? entry.account.artifacts
        : []
    const [first] = changedArtifacts(at ? recent.filter(c => c.at === at) : recent, inventory)
    filter({ view: "radar", focus: first && { item: first.change.guid } })
    navigate("loadouts")
    return
  }
  if (target === "sync") useCaptureStore.getState().setPanelOpen(true)
  else if (isPageKey(target)) navigate(target)
}
