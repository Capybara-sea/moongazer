// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Check, Trash2, UserRound } from "lucide-react"
import { type ReactNode, useState } from "react"
import { ConfirmDelete } from "@/components/ConfirmDelete"
import { ProfileAvatar } from "@/components/ProfileAvatar"
import type { Tone } from "@/components/StatusDot"
import { Tag } from "@/components/Tag"
import { Tip, useTip } from "@/components/Tip"
import { type AccountGroup, liveUid, timeLabel } from "@/domain/accounts"
import { text } from "@/i18n"
import { isHead, toBackendError } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { formatDateTime, maskUid } from "@/lib/format"
import { accountName, shownGroup, useAccountStore } from "@/stores/accountStore"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { syncOn, useCaptureStore } from "@/stores/captureStore"
import { useSnapshotStore } from "@/stores/snapshotStore"

const t = text.accounts

const DOT: Record<Tone, string> = {
  ok: "bg-(--ok)",
  warn: "bg-(--warn)",
  bad: "bg-(--err)",
  idle: "bg-(--off)",
}

function useUidText() {
  const masked = useAppearanceStore(s => s.maskUid)
  return (g: AccountGroup) =>
    g.uid === null ? text.number.missing : masked ? maskUid(g.uid) : String(g.uid)
}

/** The account the pages show: its name, and its UID for a line under it. */
export function useShownAccount() {
  const accounts = useAccountStore(s => s.accounts)
  const group = useAccountStore(shownGroup)
  const names = useAccountStore(s => s.names)
  const uidText = useUidText()
  if (!group) return null
  return {
    group,
    name: accountName(accounts, names, group.token) ?? "",
    uid: t.uid(uidText(group)),
  }
}

type FaceProps = {
  /** Auto sync's state as a dot on the picture, or none. */
  tone: Tone | null
  /** The line under the name; the account's UID, or before the first snapshot what to do. */
  line?: ReactNode
  /** Shows the open arrow. */
  trailing?: ReactNode
}

/**
 * The shown account's picture in its frame, with auto sync's dot in its
 * corner, the name and a line; before the first snapshot, a placeholder that
 * says there is no account yet.
 */
export function AccountFace({ tone, line, trailing }: FaceProps) {
  const shown = useShownAccount()
  const faces = useAccountStore(s => s.faces)
  const on = useCaptureStore(syncOn)
  const face = shown ? faces[shown.group.token] : undefined
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden className="relative flex flex-none">
        {shown ? (
          <ProfileAvatar
            picture={face?.picture}
            frame={face?.frame}
            label={shown.name}
            size="small"
          />
        ) : (
          <span className="flex size-8 items-center justify-center rounded-full bg-default text-muted">
            <UserRound className="size-4" />
          </span>
        )}
        {tone && (
          <span
            className={cn(
              "absolute -right-px -bottom-px size-2.5 rounded-full shadow-[0_0_0_2px_var(--surface-secondary)] transition-colors duration-200 motion-reduce:transition-none",
              DOT[tone],
            )}
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <Tip content={shown?.name} className="truncate font-semibold text-[13px] leading-[1.35]">
          {shown ? shown.name : t.none}
        </Tip>
        <span className="truncate text-[11px] text-muted leading-[1.4] tabular">
          {line ?? (shown ? shown.uid : t.noneHint(on))}
        </span>
      </span>
      {trailing}
    </span>
  )
}

/**
 * Every account, the shown one in bold with a check and the one auto sync
 * reads tagged; picking one shows it and closes the panel. Each has a delete
 * button, which closes the panel and hands the account to `onDelete`; the
 * one auto sync reads cannot be deleted.
 */
export function AccountList({ onDelete }: { onDelete: (account: AccountGroup) => void }) {
  const accounts = useAccountStore(s => s.accounts)
  const group = useAccountStore(s => s.group)
  const names = useAccountStore(s => s.names)
  const faces = useAccountStore(s => s.faces)
  const live = useCaptureStore(s => liveUid(s.status))
  const uidText = useUidText()
  return (
    <div className="flex flex-col gap-0.5 p-3 pb-1.5">
      <span className="px-2.5 pb-1 text-[11px] text-muted tracking-[0.08em]">{t.title}</span>
      <ul aria-label={t.pick} className="flex flex-col gap-0.5">
        {accounts.map(item => {
          const name = accountName(accounts, names, item.token) ?? ""
          const face = faces[item.token]
          const current = item.token === group?.token
          const syncing = item.uid !== null && item.uid === live
          const newest = item.snapshots[0]
          return (
            <li key={item.token} className="flex items-center gap-1">
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => {
                  useAccountStore.getState().selectAccount(item.token)
                  useCaptureStore.getState().setPanelOpen(false)
                }}
                className={cn(
                  "flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 text-left text-[13px] transition-colors duration-150 motion-reduce:transition-none",
                  current ? "bg-(--accent-soft)" : "hover:bg-default/60",
                )}
              >
                <span aria-hidden className="flex">
                  <ProfileAvatar
                    picture={face?.picture}
                    frame={face?.frame}
                    label={name}
                    size="small"
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Tip content={name} className={cn("truncate", current && "font-semibold")}>
                      {name}
                    </Tip>
                    {syncing && <Tag tone="ok">{t.syncing}</Tag>}
                  </span>
                  <span className="truncate text-[11px] text-muted tabular">
                    {t.meta(
                      uidText(item),
                      // The tag says it is read live; the time stays a time.
                      !newest
                        ? text.number.missing
                        : syncing
                          ? formatDateTime(newest.takenAt)
                          : timeLabel(newest),
                    )}
                  </span>
                </span>
                {current && <Check aria-hidden className="size-4 flex-none text-(--accent-text)" />}
              </button>
              <DeleteButton
                name={name}
                syncing={syncing}
                onPress={() => {
                  useCaptureStore.getState().setPanelOpen(false)
                  onDelete(item)
                }}
              />
            </li>
          )
        })}
      </ul>
      <p className="px-2.5 pt-1 text-[11px] text-muted">{t.follows}</p>
    </div>
  )
}

type DeleteProps = { name: string; syncing: boolean; onPress: () => void }

/** A row's delete button; the account auto sync reads says why it cannot be deleted instead. */
function DeleteButton({ name, syncing, onPress }: DeleteProps) {
  const tip = useTip<HTMLButtonElement>(syncing ? t.deleteSyncing : t.deleteLabel(name))
  return (
    <button
      {...tip.props}
      type="button"
      aria-label={
        syncing ? text.withReason(t.deleteLabel(name), t.deleteSyncing) : t.deleteLabel(name)
      }
      aria-disabled={syncing || undefined}
      onClick={() => {
        if (!syncing) onPress()
      }}
      className={cn(
        "flex size-7 flex-none items-center justify-center rounded-[8px] text-muted transition-colors duration-200 ease-[ease] motion-reduce:transition-none",
        syncing
          ? "cursor-not-allowed opacity-40"
          : "mg-press cursor-pointer hover:text-(--err) hover:before:bg-(--danger-soft)",
      )}
    >
      <Trash2 aria-hidden className="size-3.5" />
      {tip.bubble}
    </button>
  )
}

/**
 * Asks before deleting `account` (open while it is set): its snapshots, timelines, planner and
 * tasks. A failure stays in the dialog. The shown account follows the newest again if it was it.
 */
export function DeleteAccountDialog({
  account,
  onClose,
}: {
  account: AccountGroup | null
  onClose: () => void
}) {
  const accounts = useAccountStore(s => s.accounts)
  const names = useAccountStore(s => s.names)
  const uidText = useUidText()
  const [error, setError] = useState<string | null>(null)
  // The text stays while the dialog closes, so it doesn't shrink on the way out.
  const [last, setLast] = useState(account)
  if (account !== null && account !== last) setLast(account)
  const shown = account ?? last
  const name = shown ? (accountName(accounts, names, shown.token) ?? "") : ""
  const snapshots = shown?.snapshots.filter(s => !isHead(s)).length ?? 0
  const close = () => {
    setError(null)
    onClose()
  }
  const remove = async (target: AccountGroup) => {
    try {
      const ids = target.snapshots.filter(s => !isHead(s)).map(s => s.id)
      if (!(await useSnapshotStore.getState().removeAccount(target.uid, ids))) {
        setError(t.deleteReading)
        return
      }
      const store = useAccountStore.getState()
      if (store.account === target.token) store.selectAccount(null)
      close()
    } catch (e) {
      setError(text.withReason(t.deleteFailed, toBackendError(e).message))
    }
  }
  return (
    <ConfirmDelete
      open={account !== null}
      title={t.deleteTitle}
      onAnswer={yes => {
        if (yes && account) void remove(account)
        else close()
      }}
    >
      {shown && <p>{t.deleteBody(name, uidText(shown), snapshots)}</p>}
      {error && <p className="mt-2 select-text text-(--err)">{error}</p>}
    </ConfirmDelete>
  )
}
