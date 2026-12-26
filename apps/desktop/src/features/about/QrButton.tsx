// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { QrCode } from "lucide-react"
import { useState } from "react"
import { text } from "@/i18n"

type Props = {
  /** Names the button, which shows only an icon. */
  label: string
  title: string
  src: string
  alt: string
  hint: string
}

/**
 * Shows a QR code, to scan with a phone. Dark on white in both themes (the
 * svg has its own white ground): not every scanner reads a light code on a
 * dark ground.
 */
export function QrButton({ label, title, src, alt, hint }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        isIconOnly
        aria-label={label}
        onPress={() => setOpen(true)}
        className="flex-none"
      >
        <QrCode aria-hidden className="m-0 size-[15px]" />
      </Button>
      <AlertDialog isOpen={open} onOpenChange={setOpen}>
        <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
          <AlertDialog.Container>
            <AlertDialog.Dialog className="max-w-[320px]">
              <AlertDialog.Header>
                <AlertDialog.Heading>{title}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body className="flex flex-col items-center gap-3 text-[13px]">
                <img
                  src={src}
                  alt={alt}
                  width={208}
                  height={208}
                  draggable={false}
                  className="size-52 rounded-[12px]"
                />
                <p className="text-center text-muted">{hint}</p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="tertiary" onPress={() => setOpen(false)}>
                  {text.about.closeQr}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  )
}
