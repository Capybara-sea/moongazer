// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { History } from "lucide-react"
import { useEffect } from "react"
import { notice } from "@/components/noticeToast"
import { text } from "@/i18n"
import { useAccountStore } from "@/stores/accountStore"
import { nextViewing, type Viewing } from "./newerState"

/**
 * Says once per choice, wherever the user is, that the account got newer data
 * while the pages stay on an older snapshot; gone once they no longer do.
 * Renders nothing.
 */
export function NewerStateToast() {
  useEffect(() => {
    let viewing: Viewing | null = null
    let shown: string | null = null
    const close = () => {
      if (shown !== null) toast.close(shown)
      shown = null
    }
    const follow = () => {
      const { group, selectedId, select } = useAccountStore.getState()
      const next = nextViewing(viewing, group, selectedId)
      if (next === viewing) return
      viewing = next
      close()
      if (next?.newer) {
        shown = notice(History, "info", text.snapshot.newerTitle, text.snapshot.newerBody, [
          { label: text.overview.showLatest, primary: true, onPress: () => select(null) },
        ])
      }
    }
    follow()
    const unsubscribe = useAccountStore.subscribe(follow)
    return () => {
      unsubscribe()
      close()
    }
  }, [])
  return null
}
