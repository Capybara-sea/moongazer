// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, toast } from "@heroui/react"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { cancelWishRead, type WishProgress, type WishWait } from "@/lib/backend/wishes"
import { useNow } from "@/lib/useNow"
import { readingLine } from "./readNotice"

const t = text.wishes.autoRead

/** The toast's text while a read is under way: the page it is on, what it waits for, and Cancel. */
export function ReadingDetail({ progress }: { progress: WishProgress }) {
  return (
    <>
      {readingLine(progress)}
      {progress.wait && (
        <span className="block text-balance">
          <WaitText wait={progress.wait} />
        </span>
      )}
      <span className="mt-2 flex">
        <Button
          variant="outline"
          onPress={cancelRead}
          aria-label={t.cancelLabel}
          className="btn-s text-[12px]"
        >
          {t.cancel}
        </Button>
      </span>
    </>
  )
}

/** What a read waits for, a retry with its countdown. */
export function WaitText({ wait }: { wait: WishWait }) {
  return wait.kind === "slow" ? t.slow : <Countdown wait={wait} />
}

function Countdown({ wait }: { wait: Extract<WishWait, { kind: "retry" }> }) {
  const now = useNow(1000)
  const seconds = Math.max(1, Math.ceil((wait.until - now) / 1000))
  return (
    // Both places it shows in are live regions: the seconds are not read out.
    <span aria-live="off" className="tabular">
      {t.retry(seconds, wait.retry, wait.of)}
    </span>
  )
}

export function cancelRead() {
  cancelWishRead().catch(err => {
    toast(toBackendError(err).message, { variant: "danger", timeout: 0 })
  })
}
