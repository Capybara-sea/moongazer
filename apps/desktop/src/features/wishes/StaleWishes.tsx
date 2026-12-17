// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Notice } from "@/components/Notice"
import { text } from "@/i18n"
import { useStaleWishes, useWishStore } from "@/stores/wishStore"
import { updateRecords } from "./updateRecords"
import { useWishAccount } from "./wishAccount"

const t = text.wishes

/** Wishes seen as they were made have waited long for their official records: stays until they come. */
export function StaleNotice({ uid }: { uid: number }) {
  const stale = useStaleWishes(uid)
  const off = useWishStore(s => s.autoRead === false)
  const reading = useWishStore(s => s.progress !== null)
  if (!stale) return null
  return (
    <Notice
      tone="warn"
      title={t.stale.title(stale.count, stale.days)}
      detail={off ? t.stale.detailOff : t.stale.detail}
      actions={
        <Button
          size="sm"
          variant="secondary"
          isDisabled={reading}
          onPress={() => void updateRecords(uid)}
        >
          {t.read.update}
        </Button>
      }
    />
  )
}

/** The same on the menu's wishes item, seen from every page. */
export function StaleDot() {
  const { uid } = useWishAccount()
  const stale = useStaleWishes(uid)
  if (!stale) return null
  return (
    <span className="ml-auto flex">
      <span aria-hidden className="size-2 rounded-full bg-(--warn)" />
      <span className="sr-only">{t.stale.nav}</span>
    </span>
  )
}
