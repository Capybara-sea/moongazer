// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { Gem } from "lucide-react"
import { useEffect, useRef } from "react"
import { analyzePiece, percent, rollLabels } from "@/components/loadouts/labels"
import { notice } from "@/components/noticeToast"
import { assessment, changeCandidate, changedArtifacts } from "@/domain/loadouts/radar"
import { enhancementCharacter } from "@/domain/loadouts/scanReport"
import { lookup } from "@/domain/names"
import { text } from "@/i18n"
import { showNotification } from "@/lib/backend"
import { useAccountStore, useCurrentAccount } from "@/stores/accountStore"
import { useLoadoutStore } from "@/stores/loadoutStore"
import { useMessageStore } from "@/stores/messageStore"

const t = text.loadouts

/** Only the change event primes an alert. Loading an export, switching account or
 * browsing an older snapshot never creates an enhancement. */
export function LiveArtifacts() {
  const { account, snapshot, selected, artifactsAt } = useCurrentAccount()
  const uid = snapshot?.uid ?? null
  const changes = useLoadoutStore(s => s.recent)
  const ready = useLoadoutStore(s => s.ready)
  const announced = useRef(0)
  const active = useRef<string | null>(null)
  useEffect(() => {
    announced.current = 0
    void useLoadoutStore.getState().follow(uid)
    return () => {
      if (active.current !== null) toast.close(active.current)
      active.current = null
    }
  }, [uid])
  useEffect(() => {
    const latest = changes[0]
    const state = useLoadoutStore.getState()
    if (!latest || latest.at <= announced.current || !uid || state.uid !== uid || !ready) return
    if (selected !== null || useAccountStore.getState().selectedId !== null) {
      announced.current = latest.at
      return
    }
    if (!account || !snapshot?.session || !artifactsAt || artifactsAt < latest.at) return
    announced.current = latest.at
    const items = changedArtifacts(
      changes.filter(c => c.at === latest.at),
      account.artifacts,
    )
    const first = items[0]
    if (!first) return
    const { change, piece } = first
    const following = state.overlay && change.kind === "enhanced"
    const pinned = state.overlay ? state.overlayCharacter : ""
    const character =
      pinned || (following ? enhancementCharacter(state.scanReport, piece.slotKey, change.at) : "")
    const best =
      following && !character
        ? undefined
        : changeCandidate(
            piece,
            account.artifacts,
            state.settings,
            account.characters.map(c => c.key),
            character ?? "",
          )
    const result = best && assessment(best)
    const count = items.filter(item => item.change.kind === change.kind).length
    const title = t[change.kind] + (count > 1 ? ` × ${count}` : "")
    const level = change.from === undefined ? "" : `+${change.from} → `
    const parts = [
      lookup("artifactSets", piece.setKey).name,
      text.game.slots[piece.slotKey],
      `${level}+${piece.level}`,
      ...rollLabels(piece, change),
    ]
    if (best && result) {
      parts.push(
        lookup("characters", best.profile.key).name,
        `${t.now} ${result.current.toFixed(1)}`,
      )
      if (result.prediction && piece.level < 20) {
        parts.push(`${t.expected} ${best.expected.toFixed(1)}`)
        if (best.comparable) parts.push(`${t.chance} ${percent(result.prediction.chance)}`)
      }
      parts.push(t[result.verdict])
    }
    const body = parts.join(" · ")
    if (active.current !== null) toast.close(active.current)
    const id = notice(Gem, "info", title, body, [
      {
        label: t.showChanges,
        primary: true,
        onPress: () => analyzePiece(piece, best?.profile.key),
      },
    ])
    active.current = id
    window.setTimeout(() => {
      if (active.current === id) {
        toast.close(id)
        active.current = null
      }
    }, 12000)
    if (useMessageStore.getState().notify && (document.hidden || !document.hasFocus())) {
      void showNotification(
        title,
        body,
        `loadouts/${change.at}`,
        useAccountStore.getState().shownAccount ?? undefined,
      ).catch(() => {
        // The in-app notice and current session still show this change.
      })
    }
  }, [changes, uid, ready, account, snapshot, selected, artifactsAt])
  return null
}
