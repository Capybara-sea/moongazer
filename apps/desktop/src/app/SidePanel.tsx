// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { ChevronRight } from "lucide-react"
import { useState } from "react"
import type { AccountGroup } from "@/domain/accounts"
import {
  AccountFace,
  AccountList,
  DeleteAccountDialog,
  useShownAccount,
} from "@/features/accounts/AccountSwitcher"
import { SyncLoadFailed, SyncSummary, useSyncSide } from "@/features/sync/SyncCard"
import { CoreSyncControl } from "@/features/sync/SyncPanel"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { useAccountStore } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"
import { hasGameClock, useLauncherStore } from "@/stores/launcherStore"

const BLOCK =
  "btn-own-bg glass-inset flex h-auto w-full min-w-0 flex-col items-stretch justify-start gap-1.5 whitespace-normal rounded-[12px] border px-3 py-2 text-left font-normal text-foreground shadow-none transition-colors duration-200 motion-reduce:transition-none"
const CLOSED = "border-border bg-surface-secondary"
// Small, and close to the text, so a ten-digit UID fits beside it.
const ARROW = <ChevronRight aria-hidden className="-ml-1 size-3 flex-none text-muted" />

/**
 * The side menu's bottom: the account the pages show and auto sync's state
 * in one block. In a tall window each has its own lines; in a short one they
 * share two. It opens a panel beside the side menu with every account and the
 * Core's auto sync switch.
 * Deleting an account asks outside the panel, which closes on the click.
 */
export function SidePanel() {
  const status = useCaptureStore(s => s.status)
  const open = useCaptureStore(s => s.panelOpen)
  const accounts = useAccountStore(s => s.accounts)
  const shown = useShownAccount()
  const gameClock = useLauncherStore(hasGameClock)
  const { side: summary } = useSyncSide(shown?.group.uid ?? null)
  // Show only one clock in the sidebar. The popover always keeps the connection time.
  const side = gameClock && summary ? { ...summary, duration: null } : summary
  const [deleting, setDeleting] = useState<AccountGroup | null>(null)
  const dialog = <DeleteAccountDialog account={deleting} onClose={() => setDeleting(null)} />
  // Nothing to show yet while auto sync's state is read, with one account.
  const opens = accounts.length > 1 || side !== null
  const shortLine = side
    ? [side.label, side.duration].filter(Boolean).join(" · ")
    : (shown?.uid ?? undefined)
  const body = (
    <>
      {/* A window 700 px tall or more has room for two lines each. The sync half has its own
          dot there, so the picture has none. */}
      <span className="hidden min-w-0 flex-col gap-1.5 [@media(min-height:700px)]:flex">
        <AccountFace tone={null} trailing={opens && ARROW} />
        {side && (
          <>
            <span aria-hidden className="h-px bg-(--separator)" />
            <SyncSummary side={side} />
          </>
        )}
      </span>
      <span className="flex min-w-0 flex-col [@media(min-height:700px)]:hidden">
        <AccountFace
          tone={side?.tone ?? null}
          line={shown || side ? shortLine : undefined}
          trailing={opens && ARROW}
        />
      </span>
    </>
  )
  if (!opens) {
    return (
      <>
        <div className={cn(BLOCK, CLOSED)}>{body}</div>
        {dialog}
      </>
    )
  }
  return (
    <>
      <Popover isOpen={open} onOpenChange={next => useCaptureStore.getState().setPanelOpen(next)}>
        <Button
          variant="ghost"
          aria-label={text.sync.panelLabel(shown?.name ?? text.accounts.none, side?.label)}
          className={cn(
            BLOCK,
            open
              ? "border-accent bg-(--accent-soft) shadow-[0_0_0_1px_var(--accent)]"
              : cn(CLOSED, "hover:bg-default/60"),
          )}
        >
          {body}
        </Button>
        {/* Beside the side menu, level with its bottom. */}
        <Popover.Content
          placement="end bottom"
          offset={16}
          className="pop w-[460px] max-w-[calc(100vw-200px)] overflow-hidden rounded-[16px]"
        >
          <Popover.Dialog
            aria-label={text.accounts.panel}
            className="max-h-[calc(100vh-56px)] overflow-y-auto p-0 outline-none"
          >
            {accounts.length > 1 && (
              <>
                <AccountList onDelete={setDeleting} />
                <span aria-hidden className="mx-4 block h-px bg-(--separator)" />
              </>
            )}
            {status ? <CoreSyncControl className="p-[18px]" /> : side && <SyncLoadFailed />}
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      {dialog}
    </>
  )
}
