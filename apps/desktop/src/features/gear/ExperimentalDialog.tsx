// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import { useState } from "react"
import { text } from "@/i18n"
import { readStored, writeStored } from "@/lib/storage"

const t = text.gear.experimental
/** Written once the player has closed the notice. */
const TOLD_KEY = "moongazer:gear:toldExperimental"

/** Says once, the first time the page is opened, that it is experimental. */
export function ExperimentalDialog() {
  const [open, setOpen] = useState(() => readStored(TOLD_KEY) === null)
  const close = () => {
    writeStored(TOLD_KEY, "yes")
    setOpen(false)
  }
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={next => {
        if (!next) close()
      }}
    >
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="accent" />
              <AlertDialog.Heading>{t.title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="text-[13px]">
              <p>{t.body}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="primary" onPress={close}>
                {t.ok}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
