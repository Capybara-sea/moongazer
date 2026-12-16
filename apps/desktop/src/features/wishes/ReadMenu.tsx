// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button, ButtonGroup, Dropdown, toast } from "@heroui/react"
import { ChevronDown, RefreshCw } from "lucide-react"
import { useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { readWishLink, refreshWishes, wishLink } from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { useWishStore } from "@/stores/wishStore"

const t = text.wishes.read

/**
 * Reading the wish history, which happens only when asked: an update with the
 * account's key, and in its menu a full update, a link from elsewhere, and
 * copying the account's link.
 */
export function ReadMenu({ uid }: { uid: number }) {
  const reading = useWishStore(
    s => s.progress !== null && (s.progress.uid === uid || s.progress.uid === 0),
  )
  const [asking, setAsking] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const update = async (all: boolean) => {
    setAsking(true)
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
    } finally {
      setAsking(false)
    }
  }
  const copy = async () => {
    try {
      const link = await wishLink(uid)
      if (link === null) {
        toast(t.noKey, { description: t.noKeyDetail, variant: "warning" })
        return
      }
      await navigator.clipboard.writeText(link)
      toast(t.copied, { description: t.copiedDetail, variant: "success" })
    } catch (err) {
      toast(toBackendError(err).message, { variant: "danger", timeout: 0 })
    }
  }
  return (
    <>
      <ButtonGroup variant="secondary" isDisabled={asking || reading}>
        <Button onPress={() => void update(false)} className="gap-2">
          <RefreshCw
            aria-hidden
            className={cn("size-4", reading && "animate-spin motion-reduce:animate-none")}
          />
          {t.update}
        </Button>
        <Dropdown>
          <Button isIconOnly variant="secondary" isDisabled={asking || reading} aria-label={t.more}>
            <ChevronDown aria-hidden className="mg-chev size-4 in-aria-expanded:rotate-180" />
          </Button>
          <Dropdown.Popover placement="bottom end" offset={6} className="pop pop--menu w-[240px]">
            <MenuHighlight />
            <Dropdown.Menu
              aria-label={t.more}
              onAction={key => {
                if (key === "all") void update(true)
                else if (key === "link") setLinkOpen(true)
                else if (key === "copy") void copy()
              }}
            >
              <Dropdown.Item id="all" textValue={t.all}>
                <MenuLine title={t.all} hint={t.allHint} />
              </Dropdown.Item>
              <Dropdown.Item id="link" textValue={t.link}>
                <MenuLine title={t.link} hint={t.linkHint} />
              </Dropdown.Item>
              <Dropdown.Item id="copy" textValue={t.copy}>
                <MenuLine title={t.copy} hint={t.copyHint} />
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </ButtonGroup>
      <LinkDialog open={linkOpen} onClose={() => setLinkOpen(false)} />
    </>
  )
}

function MenuLine({ title, hint }: { title: string; hint: string }) {
  return (
    <span className="flex flex-col gap-px">
      <span className="text-[13px]">{title}</span>
      <span className="text-[11px] text-muted">{hint}</span>
    </span>
  )
}

/** Takes a wish history link from another tool or a browser and reads with it. */
function LinkDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState("")
  const [invalid, setInvalid] = useState(false)
  const [busy, setBusy] = useState(false)
  const close = () => {
    setUrl("")
    setInvalid(false)
    onClose()
  }
  const read = async () => {
    setBusy(true)
    try {
      if (await readWishLink(url)) close()
      else setInvalid(true)
    } catch (err) {
      toast(toBackendError(err).message, { variant: "danger", timeout: 0 })
    } finally {
      setBusy(false)
    }
  }
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={isOpen => {
        if (!isOpen) close()
      }}
    >
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="w-[480px] max-w-full">
            <AlertDialog.Header>
              <AlertDialog.Heading>{t.linkDialog.title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-2 text-[13px]">
              <p className="text-muted">{t.linkDialog.hint}</p>
              <textarea
                value={url}
                onChange={e => {
                  setUrl(e.currentTarget.value)
                  setInvalid(false)
                }}
                aria-label={t.linkDialog.title}
                aria-invalid={invalid}
                placeholder={t.linkDialog.placeholder}
                rows={4}
                spellCheck={false}
                className="mg-field resize-none break-all rounded-[9px] border bg-(--field-background) px-3 py-2 font-mono text-[12px] text-foreground"
              />
              {invalid && <p className="text-(--err) text-[12px]">{t.linkDialog.invalid}</p>}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                {t.linkDialog.cancel}
              </Button>
              <Button isDisabled={url.trim() === "" || busy} onPress={() => void read()}>
                {t.linkDialog.read}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}
