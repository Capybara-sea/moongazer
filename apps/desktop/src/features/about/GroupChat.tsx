// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import qrCode from "@community/qq-group.svg"
import { AlertDialog, Button } from "@heroui/react"
import { QrCode } from "lucide-react"
import { useState } from "react"
import { CopyLink } from "@/components/CopyLink"
import { text } from "@/i18n"

const t = text.about

/** The group's line under its title, the number a link that copies it. */
export function GroupChatHint() {
  return (
    <>
      {t.groupChatJoin}{" "}
      <CopyLink value={t.groupNumber} label={t.copyGroupNumber} copiedLabel={t.groupNumberCopied} />
      {t.groupChatRest}
    </>
  )
}

/**
 * Shows the QQ group's QR code, to scan with a phone. Dark on white in both
 * themes (the svg has its own white ground): not every scanner reads a light
 * code on a dark ground.
 */
export function GroupQrButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="secondary"
        isIconOnly
        aria-label={t.showGroupQr}
        onPress={() => setOpen(true)}
        className="size-9 flex-none rounded-[9px] border border-border bg-transparent text-foreground"
      >
        <QrCode aria-hidden className="m-0 size-[15px]" />
      </Button>
      <AlertDialog isOpen={open} onOpenChange={setOpen}>
        <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
          <AlertDialog.Container>
            <AlertDialog.Dialog className="max-w-[320px]">
              <AlertDialog.Header>
                <AlertDialog.Heading>{t.groupChat}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body className="flex flex-col items-center gap-3 text-[13px]">
                <img
                  src={qrCode}
                  alt={t.groupQrAlt}
                  width={208}
                  height={208}
                  draggable={false}
                  className="size-52 rounded-[12px]"
                />
                <p className="text-center text-muted">{t.groupQrHint}</p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={() => setOpen(false)}>
                  {t.closeGroupQr}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  )
}
