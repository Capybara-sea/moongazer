// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { useEffect } from "react"
import { text } from "@/i18n"
import { onWishLive, onWishProgress, onWishRead, type WishReadEnd } from "@/lib/backend/wishes"
import { useWishStore } from "@/stores/wishStore"
import { ReadingDetail } from "./ReadProgress"
import { readLines } from "./readNotice"

type ToastOptions = NonNullable<Parameters<typeof toast>[1]>

/**
 * Takes the wish history reads' events, wherever the user is: a bottom-right
 * toast spins while a read is under way, with its Cancel, and then says how it
 * ended. Also shows the wishes seen as they are made, and reads the auto read
 * setting. Renders nothing.
 */
export function WishEvents() {
  useEffect(() => {
    void useWishStore.getState().loadAutoRead()
    void useWishStore.getState().refreshWaiting()
    // One toast at a time: a read takes over the last one's.
    let shown: string | null = null
    let reading = false
    let closed = false
    const show = (title: string, options: ToastOptions) => {
      shown = shown === null ? toast(title, options) : toast.update(shown, title, options)
    }
    const listening = [
      onWishProgress(progress => {
        useWishStore.getState().onProgress(progress)
        // The page's header shows it; nobody asked to be told.
        if (progress.unasked) return
        if (!reading) closed = false
        reading = true
        // Closed by the user: only the read's end shows again.
        if (closed) return
        const { reading: title, waiting } = text.wishes.autoRead
        show(progress.wait?.kind === "start" ? waiting : title, {
          isLoading: true,
          timeout: 0,
          variant: "default",
          description: <ReadingDetail progress={progress} />,
          onClose: () => {
            closed = true
          },
        })
      }),
      onWishRead(end => {
        useWishStore.getState().onRead(end)
        if (end.unasked && !end.added.some(([, count]) => count > 0)) return
        const [title = "", detail] = readLines(end)
        show(title, {
          description: detail,
          variant: readVariant(end.error),
          isLoading: false,
          // A failure stays until closed: it says what to do, and nothing else on the page does.
          timeout: end.error && end.error !== "stopped" ? 0 : 6000,
        })
        reading = false
      }),
      onWishLive(uid => useWishStore.getState().onLive(uid)),
    ]
    return () => {
      for (const unlisten of listening) void unlisten.then(stop => stop())
    }
  }, [])
  return null
}

/** Green when a read worked, red when it failed, amber when it stopped short or was refused. */
function readVariant(error: WishReadEnd["error"]) {
  if (error === null) return "success" as const
  return error === "expired" || error === "failed" ? ("danger" as const) : ("warning" as const)
}
