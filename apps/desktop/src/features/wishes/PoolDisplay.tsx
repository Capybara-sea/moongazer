// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { SlidersHorizontal, Trash2 } from "lucide-react"
import { useState } from "react"
import { Switch } from "@/components/Switch"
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
  const open = useWishStore(s => s.displayOpen)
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
      <Popover isOpen={open} onOpenChange={store().setDisplayOpen}>
        <Button
          variant="secondary"
          aria-label={t.display.button}
          className="gap-1.5 max-[620px]:w-9 max-[620px]:min-w-0 max-[620px]:px-0"
        >
          <SlidersHorizontal aria-hidden size={16} />
          <span className="max-[620px]:hidden">{t.display.button}</span>
        </Button>
        <Popover.Content
          placement="bottom end"
          offset={6}
          className="pop w-[300px] max-w-[calc(100vw-32px)]"
        >
          <Popover.Dialog aria-label={t.display.title} className="pop-pad text-[13px] outline-none">
            <span className="text-[11px] text-muted tracking-[0.08em]">{t.display.title}</span>
            {options.map(option => (
              <div key={option.label} className="flex items-center gap-3">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span>{option.label}</span>
                  <span className="text-[11px] text-muted">{option.note}</span>
                </span>
                <Switch checked={option.on} label={option.label} onChange={option.set} />
              </div>
            ))}
            <span className="text-[11px] text-muted">{t.display.note}</span>
            <span aria-hidden className="h-px bg-(--separator)" />
            <span className="text-[11px] text-muted tracking-[0.08em]">{t.settings.files}</span>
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
            <Button
              variant="danger-soft"
              size="sm"
              isDisabled={busy || !settledAccount}
              onPress={() => {
                const wishes = store()
                const selection = wishArchiveTarget(wishes, uid)
                const account = useAccountStore.getState()
                const token = account.group?.token ?? null
                if (!selection || !isShownWishArchive(account, wishes.wishUids, uid, token)) return
                wishes.setDisplayOpen(false)
                setTarget({ archive: selection, accountToken: token })
              }}
              className="w-full gap-1.5 font-normal text-[13px]"
            >
              <Trash2 aria-hidden size={14} />
              {t.deleteArchive.action}
            </Button>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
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
