// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button, Popover } from "@heroui/react"
import { ChevronDown, ExternalLink, Upload } from "lucide-react"
import { useMemo, useState } from "react"
import { CheckboxField } from "@/components/CheckboxField"
import { MenuHighlight } from "@/components/MenuHighlight"
import { ugcRanks } from "@/domain/ugcWishes"
import { ITEM_IDS, itemOf, misfiledIds, rankOf, type WishRecord } from "@/domain/wishes"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import {
  exportWishFile,
  type FileAccount,
  importWishFile,
  openUigf,
  readWishFile,
} from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { formatDate, shownUid } from "@/lib/format"
import { useAccountStore } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useWishStore } from "@/stores/wishStore"
import { itemView } from "./items"
import { updateRecords } from "./updateRecords"

const t = text.wishes

type Asking = { text: string; accounts: FileAccount[] }

/**
 * Imports a UIGF file into the shown account. A file of just this account is
 * imported at once; otherwise the user picks which of its accounts, among the
 * ones Moongazer knows, to import (no account is made for a UID it does not).
 */
export function ImportButton({
  uid,
  primary = false,
  outline = false,
  size,
  className,
}: {
  uid: number
  primary?: boolean
  size?: "sm"
  /** Outlined, as the settings page's row buttons, instead of filled. */
  outline?: boolean
  /** The look where it sits, such as the settings page's row buttons. */
  className?: string
}) {
  const accounts = useAccountStore(s => s.accounts)
  const masked = useAppearanceStore(s => s.maskUid)
  const wishUids = useWishStore(s => s.wishUids)
  const known = useMemo(
    () => new Set([uid, ...wishUids, ...accounts.flatMap(g => (g.uid === null ? [] : [g.uid]))]),
    [accounts, uid, wishUids],
  )
  const [asking, setAsking] = useState<Asking | null>(null)
  // The last one stays rendered while the dialog fades out.
  const [shownAsking, setShownAsking] = useState(asking)
  if (asking && asking !== shownAsking) setShownAsking(asking)
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const store = useWishStore.getState

  const finish = async (fileText: string, uids: number[]) => {
    setBusy(true)
    try {
      const results = await importWishFile(fileText, uids)
      void store().refreshUids()
      const active = store()
      if (active.uid !== uid) return
      await active.load(uid, true)
      const loaded = store()
      if (loaded.uid !== uid) return
      loaded.setNotice({
        kind: "import",
        results,
        uid,
        misfiled: misfiledIds(loaded.records).length,
      })
    } catch (error) {
      const active = store()
      if (active.uid === uid) {
        active.setNotice({
          kind: "error",
          message: text.withReason(t.notice.importFailed, toBackendError(error).message),
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const read = async () => {
    let picked: Awaited<ReturnType<typeof readWishFile>>
    setBusy(true)
    try {
      picked = await readWishFile()
    } catch (error) {
      if (store().uid !== uid) return
      const failure = toBackendError(error)
      const message =
        failure.kind === "oldVersion"
          ? t.notice.oldVersion(failure.message)
          : failure.kind === "notJson" || failure.kind === "notUigf"
            ? t.notice.notUigf
            : text.withReason(t.notice.importFailed, failure.message)
      store().setNotice({ kind: "error", message })
      return
    } finally {
      setBusy(false)
    }
    if (picked === null || store().uid !== uid) return
    const { text: fileText, accounts: inFile } = picked
    if (inFile.length === 0) {
      store().setNotice({ kind: "error", message: t.notice.noGenshin })
    } else if (inFile.length === 1 && inFile[0]?.uid === uid) {
      await finish(fileText, [uid])
    } else if (!inFile.some(account => known.has(account.uid))) {
      store().setNotice({ kind: "error", message: t.notice.noMatch })
    } else {
      setPicked(new Set(inFile.flatMap(a => (known.has(a.uid) ? [a.uid] : []))))
      setAsking({ text: fileText, accounts: inFile })
    }
  }

  return (
    <>
      <Button
        variant={primary ? "primary" : outline ? "outline" : "secondary"}
        size={size}
        isDisabled={busy}
        onPress={() => void read()}
        className={className ?? "gap-2"}
      >
        <Upload aria-hidden className="size-4" />
        {primary ? t.importFile : t.importButton}
      </Button>
      <AlertDialog
        isOpen={asking !== null}
        onOpenChange={open => {
          if (!open) setAsking(null)
        }}
      >
        <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
          <AlertDialog.Container>
            <AlertDialog.Dialog className="w-[420px] max-w-full">
              <AlertDialog.Header>
                <AlertDialog.Heading>{t.importDialog.title}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body className="flex flex-col gap-2 text-[13px]">
                {shownAsking?.accounts.map(account => {
                  const line = t.importDialog.line(shownUid(account.uid, masked), account.records)
                  return known.has(account.uid) ? (
                    <CheckboxField
                      key={account.uid}
                      checked={picked.has(account.uid)}
                      label={line}
                      onChange={on => {
                        const next = new Set(picked)
                        if (on) next.add(account.uid)
                        else next.delete(account.uid)
                        setPicked(next)
                      }}
                    />
                  ) : (
                    <span key={account.uid} className="flex flex-col py-1 text-muted">
                      <span className="tabular">{line}</span>
                      <span className="text-[12px]">{t.importDialog.unknown}</span>
                    </span>
                  )
                })}
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="tertiary">
                  {t.importDialog.cancel}
                </Button>
                <Button
                  isDisabled={picked.size === 0 || busy}
                  onPress={() => {
                    if (!asking) return
                    setAsking(null)
                    void finish(asking.text, [...picked])
                  }}
                >
                  {t.importDialog.confirm}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  )
}

type ExportProps = {
  uid: number
  name: string
  records: readonly WishRecord[]
  /** A secondary button with this look, instead of the primary one. */
  className?: string
  /** With className, outlined instead of filled. */
  outline?: boolean
  size?: "sm"
}

/** Exports the account's every record as a UIGF v4 file, its items named in the UI's language. */
export function ExportMenu({ uid, name, records, className, outline = false, size }: ExportProps) {
  const [open, setOpen] = useState(false)
  const store = useWishStore.getState
  const live = records.filter(record => record.live).length
  const run = async () => {
    setOpen(false)
    // Every known item, not only those of the records shown: a read under way
    // may have stored newer ones.
    const items: Record<number, [string, string, number]> = {}
    for (const itemId of ITEM_IDS) {
      const item = itemOf(itemId)
      const rank = rankOf(itemId)
      if (item && rank > 0) items[itemId] = [itemView(itemId).name, t.itemTypes[item.kind], rank]
    }
    try {
      const exported = await exportWishFile(
        uid,
        items,
        ugcRanks(),
        t.uigfLang,
        t.exportName(name, formatDate(Date.now()).replaceAll("-", "")),
      )
      if (exported !== null) store().setNotice({ kind: "export", ...exported })
    } catch (error) {
      store().setNotice({
        kind: "error",
        message: text.withReason(t.notice.exportFailed, toBackendError(error).message),
      })
    }
  }
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button
        variant={className ? (outline ? "outline" : "secondary") : "primary"}
        size={size}
        className={className ?? "gap-1.5"}
        aria-haspopup="menu"
      >
        {t.exportButton}
        <ChevronDown aria-hidden className={cn("mg-chev size-3.5", open && "rotate-180")} />
      </Button>
      <Popover.Content placement="bottom end" offset={6} className="pop pop--menu w-[260px]">
        <MenuHighlight />
        <Popover.Dialog
          aria-label={t.exportButton}
          className="pop-rows flex flex-col text-[13px] outline-none"
        >
          <button
            type="button"
            onClick={() => void run()}
            className="pop-row flex cursor-pointer flex-col items-start gap-px text-left"
          >
            <span>{t.exportFile}</span>
            <span className="text-[11px] text-muted tabular">
              {t.exportLine(name, records.length - live)}
            </span>
          </button>
          {live > 0 && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                void updateRecords(uid)
              }}
              className="pop-row flex cursor-pointer flex-col items-start gap-px text-left"
            >
              <span>{t.exportUpdate}</span>
              <span className="text-(--warn) text-[11px] tabular">{t.exportMissing(live)}</span>
            </button>
          )}
          <span aria-hidden className="mx-1.5 my-1 h-px bg-(--separator)" />
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              void openUigf().catch(() => {})
            }}
            className={cn(
              "pop-row flex cursor-pointer items-center gap-1.5 text-(--accent-text) text-[12px]",
            )}
          >
            {t.aboutUigf}
            <ExternalLink aria-hidden className="size-3" />
          </button>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
