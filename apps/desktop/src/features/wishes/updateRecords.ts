// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { toast } from "@heroui/react"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { refreshWishes } from "@/lib/backend/wishes"

const t = text.wishes.read

/** Reads the account's wish history, every page with `all`; says what is missing when it cannot. */
export async function updateRecords(uid: number, all = false) {
  try {
    const result = await refreshWishes(uid, all)
    if (result !== "reading") {
      toast(result === "off" ? t.off : t.noKey, {
        description: result === "off" ? t.offDetail : t.noKeyDetail,
        variant: "warning",
      })
    }
  } catch (err) {
    toast(toBackendError(err).message, { variant: "danger", timeout: 0 })
  }
}
