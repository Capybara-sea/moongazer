// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Dropdown, toast } from "@heroui/react"
import { ChevronDown, CircleCheck } from "lucide-react"
import { useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { notice } from "@/components/noticeToast"
import { text } from "@/i18n"
import { exportGoodFile, type Snapshot, toBackendError } from "@/lib/backend"
import { revealFile } from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { formatDate } from "@/lib/format"

const t = text.overview.export

/**
 * The menu at the import button's end: saving the snapshot the page shows as
 * a GOOD file, or why it cannot be. In the menu, not a button of its own: the
 * header has no room for one more at the smallest window's width.
 */
export function ExportMenu({ snapshot }: { snapshot?: Snapshot }) {
  const [busy, setBusy] = useState(false)
  const blocked = !snapshot ? t.noSnapshot : snapshot.hasRaw ? null : t.notKept
  const save = async () => {
    if (!snapshot) return
    setBusy(true)
    try {
      const file = await exportGoodFile(snapshot.id, `GOOD_${formatDate(snapshot.takenAt)}.json`)
      if (file === null) return
      const name = file.path.split(/[\\/]/).at(-1) ?? file.path
      notice(
        CircleCheck,
        "success",
        t.exported(file.characters, file.weapons, file.artifacts),
        name,
        [{ label: t.reveal, onPress: () => void revealFile(file.path).catch(() => {}) }],
      )
    } catch (error) {
      const { kind, message } = toBackendError(error)
      toast(t.failed, {
        description: kind === "notKept" ? t.notKept : message,
        variant: "danger",
        timeout: 0,
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dropdown>
      <Button isIconOnly aria-label={t.more} className="w-8 min-w-8">
        <ChevronDown aria-hidden className="mg-chev size-4 in-aria-expanded:rotate-180" />
      </Button>
      <Dropdown.Popover placement="bottom end" offset={6} className="pop pop--menu w-[290px]">
        <MenuHighlight />
        <Dropdown.Menu
          aria-label={t.more}
          disabledKeys={busy || blocked ? ["good"] : []}
          onAction={() => void save()}
        >
          <Dropdown.Item id="good" textValue={t.good}>
            <span className="flex flex-col gap-px">
              <span className={cn("text-[13px]", blocked && "opacity-50")}>{t.good}</span>
              <span className="text-[11px] text-muted">{blocked ?? t.hint}</span>
            </span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  )
}
