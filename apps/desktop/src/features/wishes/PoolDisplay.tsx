// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Trash2 } from "lucide-react"
import { useState } from "react"
import { ShowOption, ShowSettings } from "@/components/ShowSettings"
import type { UgcRecord } from "@/domain/ugcWishes"
import type { PoolSummary, WishRecord } from "@/domain/wishes"
import { text } from "@/i18n"
import { useRoute } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useWishStore, type WishArchiveTarget, wishArchiveTarget } from "@/stores/wishStore"
import { DeleteWishArchive } from "./DeleteWishArchive"
import { ExportMenu, ImportButton } from "./ImportExport"
import { emptyPoolNames } from "./poolCards"
import { isShownWishArchive } from "./wishAccount"

const t = text.wishes
const POPOVER_BUTTON = "flex-1 gap-1.5 px-3 font-normal text-[13px]"

type Props = {
  pools: readonly PoolSummary[]
  ugc: readonly UgcRecord[]
  uid: number
  name: string
  records: readonly WishRecord[]
}

/**
 * The wishes page's settings: which pools the records show (the ones without
 * records and the novice wish can be hidden), and UIGF files in and out.
 */
export function PoolDisplay({ pools, ugc, uid, name, records }: Props) {
  const [target, setTarget] = useState<{
    archive: WishArchiveTarget
    accountToken: number | null
  } | null>(null)
  const route = useRoute()
  const accountToken = useAccountStore(s => s.group?.token ?? null)
  const settledAccount = useAccountStore(
    s => !s.shown || (s.group?.token ?? null) === s.shownAccount,
  )
  // Changing account invalidates the consent even if it still shows the same fallback archive.
  if (
    target &&
    (target.accountToken !== accountToken ||
      route.page !== "wishes" ||
      (route.param && route.param !== "records"))
  )
    setTarget(null)
  const busy = useWishStore(s => s.deletingUid !== null || s.progress !== null)
  const hideEmpty = useWishStore(s => s.hideEmpty)
  const hideNovice = useWishStore(s => s.hideNovice)
  const store = useWishStore.getState
  const empty = t.list(emptyPoolNames(pools, ugc))
  const options = [
    {
      label: t.display.hideEmpty,
      note: t.display.hideEmptyNote(empty),
      on: hideEmpty,
      set: store().setHideEmpty,
    },
    {
      label: t.display.hideNovice,
      note: t.display.hideNoviceNote,
      on: hideNovice,
      set: store().setHideNovice,
    },
  ]
  return (
    <>
      <ShowSettings title={t.display.title}>
        {options.map(option => (
          <ShowOption
            key={option.label}
            name={option.label}
            hint={option.note}
            on={option.on}
            onChange={option.set}
          />
        ))}
        <p className="pt-1 text-[12px] text-muted">{t.display.note}</p>
        <span aria-hidden className="my-3 h-px bg-(--separator)" />
        <h3 className="mb-2 font-semibold">{t.settings.files}</h3>
        <div className="flex items-center gap-2">
          <ImportButton uid={uid} size="sm" className={POPOVER_BUTTON} />
          <ExportMenu
            uid={uid}
            name={name}
            records={records}
            size="sm"
            className={POPOVER_BUTTON}
          />
        </div>
        {/* Closes the popover as it asks: the dialog would open over it. */}
        <Button
          slot="close"
          variant="danger-soft"
          size="sm"
          isDisabled={busy || !settledAccount}
          onPress={() => {
            const wishes = store()
            const selection = wishArchiveTarget(wishes, uid)
            const account = useAccountStore.getState()
            const token = account.group?.token ?? null
            if (!selection || !isShownWishArchive(account, wishes.wishUids, uid, token)) return
            setTarget({ archive: selection, accountToken: token })
          }}
          className="mt-2 w-full gap-1.5 font-normal text-[13px]"
        >
          <Trash2 aria-hidden size={14} />
          {t.deleteArchive.action}
        </Button>
      </ShowSettings>
      {target && (
        <DeleteWishArchive
          target={target.archive}
          accountToken={target.accountToken}
          name={name}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  )
}
