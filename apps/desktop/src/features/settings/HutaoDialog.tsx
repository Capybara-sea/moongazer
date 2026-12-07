// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { AlertDialog } from "@heroui/react"
import { LoaderCircle } from "lucide-react"
import type { ReactNode } from "react"
import { text } from "@/i18n"
import type { HutaoDataset } from "@/lib/backend/hutao"
import { toBackendError } from "@/lib/backend/shared"
import { cn } from "@/lib/cn"
import { formatDate, maskUid } from "@/lib/format"

const t = text.hutao

/** Reading or saving, with a spinner, above the dialog's contents. */
export function HutaoBusy({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-muted">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      {label}
    </p>
  )
}

export function hutaoError(error: unknown) {
  return t.errors[toBackendError(error).kind] ?? t.failed
}

export function datasetName(dataset: HutaoDataset, masked: boolean) {
  return [
    t.kinds[dataset.kind],
    dataset.name || (dataset.uid === null ? t.unnamed : null),
    dataset.uid === null ? null : hutaoUidLabel(dataset.uid, masked),
  ]
    .filter(Boolean)
    .join(" · ")
}

export const hutaoUidLabel = (uid: number, masked: boolean) => `UID ${masked ? maskUid(uid) : uid}`

export function datasetDates({ firstAt, lastAt }: HutaoDataset) {
  if (firstAt === null || lastAt === null) return null
  const first = formatDate(firstAt)
  const last = formatDate(lastAt)
  return first === last ? first : `${first} – ${last}`
}

type Props = {
  open: boolean
  title: string
  busy?: boolean
  /** The dialog's width: the import's lists need 700 px, the restore's form less. */
  className?: string
  onClose: () => void
  children: ReactNode
  footer: ReactNode
}

export function HutaoDialog({
  open,
  title,
  busy = false,
  className,
  onClose,
  children,
  footer,
}: Props) {
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={isOpen => {
        if (!isOpen && !busy) onClose()
      }}
    >
      <AlertDialog.Backdrop isDismissable={!busy} isKeyboardDismissDisabled={busy}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className={cn("w-[700px] max-w-full", className)}>
            <AlertDialog.Header>
              <AlertDialog.Heading>{title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto p-1 text-[13px]">
              {children}
            </AlertDialog.Body>
            <AlertDialog.Footer>{footer}</AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
