// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, toast } from "@heroui/react"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { cancelWishRead, type WishProgress, type WishWait } from "@/lib/backend/wishes"
import { useNow } from "@/lib/useNow"
import { readingLine } from "./readNotice"

const t = text.wishes.autoRead

/** The toast's text while a read is under way or about to be: its page, what it waits for, Cancel. */
export function ReadingDetail({ progress }: { progress: WishProgress }) {
  return (
    <>
      {progress.wait?.kind !== "start" && readingLine(progress)}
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

/** What a read waits for, with a countdown to its start or retry. */
export function WaitText({ wait }: { wait: WishWait }) {
  return wait.kind === "slow" ? t.slow : <Countdown wait={wait} />
}

function Countdown({ wait }: { wait: Exclude<WishWait, { kind: "slow" }> }) {
  const now = useNow(1000)
  const seconds = Math.max(1, Math.ceil((wait.until - now) / 1000))
  return (
    // Both places it shows in are live regions: the seconds are not read out.
    <span aria-live="off" className="tabular">
      {wait.kind === "start" ? t.start(seconds) : t.retry(seconds, wait.retry, wait.of)}
    </span>
  )
}

export function cancelRead() {
  cancelWishRead().catch(err => {
    toast(toBackendError(err).message, { variant: "danger", timeout: 0 })
  })
}
