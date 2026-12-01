// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { AlertDialog } from "@heroui/react"
import type { ReactNode } from "react"
import { text } from "@/i18n"
import type { HutaoDataset } from "@/lib/backend/hutao"
import { toBackendError } from "@/lib/backend/shared"
import { formatDate, maskUid } from "@/lib/format"

const t = text.hutao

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
  onClose: () => void
  children: ReactNode
  footer: ReactNode
}

export function HutaoDialog({ open, title, busy = false, onClose, children, footer }: Props) {
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={isOpen => {
        if (!isOpen && !busy) onClose()
      }}
    >
      <AlertDialog.Backdrop isDismissable={!busy} isKeyboardDismissDisabled={busy}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[700px] max-w-full">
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
