// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button, toast } from "@heroui/react"
import { ExternalLink } from "lucide-react"
import { useState } from "react"
import {
  ARCANA_BACKGROUND,
  type ArcanaView,
  type ArcanumRow,
  boxCode,
  roman,
} from "@/domain/arcana"
import { text } from "@/i18n"
import { openArcanaExchange, toBackendError } from "@/lib/backend"

const t = text.arcanaPage

export const iconUrl = (icon: string) => `http://icon.localhost/${icon}`

/** A card's full art on the starry ground, how many are held and how cards are come by. */
export function CardDialog({ row, onClose }: { row: ArcanumRow | null; onClose: () => void }) {
  // The last one stays rendered while the dialog fades out.
  const [shown, setShown] = useState(row)
  if (row && row !== shown) setShown(row)
  return (
    <AlertDialog isOpen={row !== null} onOpenChange={open => !open && onClose()}>
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[600px] max-w-full">
            {shown && (
              <div className="flex gap-5">
                <div
                  className="grid h-[332px] w-[232px] flex-none place-items-center overflow-hidden rounded-[12px] bg-[#0b1024] bg-center bg-cover"
                  style={{ backgroundImage: `url(${iconUrl(ARCANA_BACKGROUND)})` }}
                >
                  <img
                    src={iconUrl(shown.info.art)}
                    alt={shown.info.full}
                    draggable={false}
                    className="h-[312px] w-auto"
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[12px] text-muted tabular">{roman(shown.info.id)}</span>
                    <AlertDialog.Heading>{t.fullName(shown.info.full)}</AlertDialog.Heading>
                  </div>
                  <span className="text-[13px] tabular">
                    {shown.count > 0 ? t.held(shown.count) : t.notHeld}
                  </span>
                  <div className="flex flex-col gap-2 text-[13px] text-muted leading-[1.6]">
                    <span className="font-semibold text-foreground">{t.obtain}</span>
                    <p>{t.obtainBody}</p>
                    <span className="font-semibold text-foreground">{t.trade}</span>
                    <p>{t.tradeBody}</p>
                  </div>
                </div>
              </div>
            )}
            <AlertDialog.Footer>
              <Button autoFocus variant="tertiary" onPress={onClose}>
                {t.close}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

type SiteProps = {
  open: boolean
  /** The cards held: their Box code goes with the site's address. */
  view: ArcanaView
  /** The account's UID, given to the site with the code; null when unknown. */
  uid: number | null
  onClose: () => void
}

/** Asks before opening the third-party exchange site, saying whose it is and what goes with the link. */
export function SiteDialog({ open, view, uid, onClose }: SiteProps) {
  const sent = view.kinds > 0
  return (
    <AlertDialog isOpen={open} onOpenChange={next => !next && onClose()}>
      {/* A question: a click outside does not close it, Esc does. */}
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="accent">
                <ExternalLink aria-hidden className="size-5" />
              </AlertDialog.Icon>
              <AlertDialog.Heading>{t.siteTitle}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-2 text-[13px]">
              <p>{sent ? t.siteSends(view.kinds, view.boxCopies, uid !== null) : t.siteBody}</p>
              {sent && view.capped > 0 && <p>{t.siteCapped(view.capped)}</p>}
              <p className="text-[12px] text-muted">{t.siteNote}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button autoFocus variant="tertiary" onPress={onClose}>
                {t.cancel}
              </Button>
              <Button
                variant="primary"
                onPress={() => {
                  onClose()
                  const code = sent ? boxCode(view.rows.map(row => row.count)) : null
                  openArcanaExchange(code, sent ? uid : null).catch((error: unknown) => {
                    toast(t.openFailed, {
                      description: toBackendError(error).message,
                      variant: "danger",
                      timeout: 0,
                    })
                  })
                }}
              >
                {t.openSite}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
