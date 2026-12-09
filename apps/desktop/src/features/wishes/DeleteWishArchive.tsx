// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { maskUid } from "@/lib/format"
import { parseRoute } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { sameWishArchive, useWishStore, type WishArchiveTarget } from "@/stores/wishStore"
import { isShownWishArchive } from "./wishAccount"

const t = text.wishes.deleteArchive

/** An account name is not necessarily unique. Always show the UID, respecting privacy mode. */
function archiveLabel(name: string, uid: number, masked: boolean) {
  const uidLabel = `UID ${masked ? maskUid(uid) : uid}`
  const fallbackName =
    name === String(uid) || name === `UID ${uid}` || name === `UID ${maskUid(uid)}`
  return fallbackName ? uidLabel : `${name} · ${uidLabel}`
}

export function DeleteWishArchive({
  target,
  accountToken,
  name,
  onClose,
}: {
  target: WishArchiveTarget
  accountToken: number | null
  name: string
  onClose: () => void
}) {
  const [typed, setTyped] = useState("")
  const [error, setError] = useState<string | null>(null)
  const same = useWishStore(s => sameWishArchive(s, target))
  const reading = useWishStore(s => s.progress !== null)
  const busy = useWishStore(s => s.deletingUid !== null)
  const masked = useAppearanceStore(s => s.maskUid)
  const label = archiveLabel(name, target.uid, masked)
  const ordinary = target.records.length
  const ugc = target.ugc.length
  const enabled = same && !reading && typed === t.keyword
  const answer = async (yes: boolean) => {
    const store = useWishStore.getState()
    if (store.deletingUid !== null) return
    if (!yes) {
      onClose()
      return
    }
    if (typed !== t.keyword) return
    // The old snapshot may briefly remain on screen while a newly selected account loads.
    const account = useAccountStore.getState()
    const route = parseRoute(location.hash)
    if (
      !isShownWishArchive(account, store.wishUids, target.uid, accountToken) ||
      route.page !== "wishes" ||
      (route.param && route.param !== "records")
    ) {
      onClose()
      return
    }
    setError(null)
    try {
      const result = await store.deleteArchive(target)
      if (result === "deleted") {
        const shown = archiveLabel(name, target.uid, useAppearanceStore.getState().maskUid)
        toast(t.success(shown, ordinary + ugc), { variant: "success" })
        onClose()
      } else {
        setError(result === "changed" ? t.changed : t.reading)
      }
    } catch (e) {
      setError(text.withReason(t.failed, toBackendError(e).message))
    }
  }
  return (
    <ConfirmDelete
      open
      title={t.confirmTitle}
      canConfirm={enabled}
      busy={busy}
      onAnswer={yes => void answer(yes)}
    >
      <div className="flex flex-col gap-2.5">
        <div className="rounded-[9px] border border-border bg-default/30 px-3 py-2">
          <p className="break-words font-medium tabular">{label}</p>
          <p className="mt-0.5 text-[12px] text-muted tabular">{t.counts(ordinary, ugc)}</p>
        </div>
        <p>{t.warning}</p>
        <p className="text-[12px] text-muted">{t.backup}</p>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium">{t.instruction(t.keyword)}</span>
          <input
            type="text"
            value={typed}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            onChange={e => setTyped(e.currentTarget.value)}
            className="mg-field h-9 rounded-[8px] border bg-(--field-background) px-2.5 text-foreground"
          />
        </label>
        {(!same || reading || error) && (
          <p role="alert" className="select-text text-(--err)">
            {!same ? t.changed : reading ? t.reading : error}
          </p>
        )}
      </div>
    </ConfirmDelete>
  )
}
