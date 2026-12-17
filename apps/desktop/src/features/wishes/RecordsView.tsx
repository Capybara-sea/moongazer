// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Check, CircleHelp, LoaderCircle, X } from "lucide-react"
import { useCallback, useMemo, useState } from "react"
import { Tip } from "@/components/Tip"
import {
  POOLS,
  type PoolKey,
  type PoolSummary,
  pullsByPool,
  type WishRecord,
} from "@/domain/wishes"
import { text } from "@/i18n"
import { toBackendError } from "@/lib/backend"
import { revealFile } from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { formatDateTime, shownUid } from "@/lib/format"
import { navigate } from "@/lib/route"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useWishStore, type WishNotice } from "@/stores/wishStore"
import { FullRecords } from "./FullRecords"
import { poolHidden } from "./items"
import { PoolDeck } from "./PoolDeck"
import { PoolDisplay } from "./PoolDisplay"
import { type CardKey, poolCard, ugcCards } from "./poolCards"
import { ReadMenu } from "./ReadMenu"
import { cancelRead, WaitText } from "./ReadProgress"
import { bannerName } from "./readNotice"

const t = text.wishes

type Props = {
  uid: number
  name: string
  records: readonly WishRecord[]
  pools: readonly PoolSummary[]
}

/** The records: each pool's card in a stack, with the view's buttons above them. */
export function RecordsView({ uid, name, records, pools }: Props) {
  const hideEmpty = useWishStore(s => s.hideEmpty)
  const hideNovice = useWishStore(s => s.hideNovice)
  const ugc = useWishStore(s => s.ugc)
  const [full, setFull] = useState<PoolKey | "all" | null>(null)
  const shown = pools.filter(pool => !poolHidden(pool, hideEmpty, hideNovice))
  const cards = useMemo(() => {
    const pulls = pullsByPool(records)
    const genshin = pools
      .filter(pool => !poolHidden(pool, hideEmpty, hideNovice))
      .map(pool => poolCard(pool, pulls[pool.key]))
    return [...genshin, ...ugcCards(ugc, hideEmpty)]
  }, [records, pools, hideEmpty, hideNovice, ugc])
  const onFull = useCallback((key: CardKey) => {
    const pool = POOLS.find(p => p === key)
    if (pool) setFull(pool)
  }, [])
  return (
    <>
      <NoticeBar uid={uid} />
      <PoolDeck
        cards={cards}
        onFull={onFull}
        tools={
          <>
            <PoolDisplay pools={pools} ugc={ugc} uid={uid} name={name} records={records} />
            <ReadMenu uid={uid} />
          </>
        }
      />
      <FullRecords
        pool={full}
        name={name}
        records={records}
        shown={shown.map(pool => pool.key)}
        onPool={setFull}
        onClose={() => setFull(null)}
      />
    </>
  )
}

/** Whether the game's history is read by itself, when it last was and the wishes it lacks yet; with a read under way, how it goes. */
export function AutoReadLine({ uid }: { uid: number }) {
  const autoRead = useWishStore(s => s.autoRead)
  const readAt = useWishStore(s => s.readAt)
  const progress = useWishStore(s => s.progress)
  const live = useWishStore(s => s.records.filter(record => record.live).length)
  if (autoRead === null) return null
  // A link's account is 0 until its first records come.
  if (progress && (progress.uid === uid || progress.uid === 0)) {
    const { banners, wait } = progress
    return (
      <div
        role="status"
        // Cancel and the spinner always fit; the pools give way first, then the text.
        className="flex min-w-16 items-center gap-x-2.5 overflow-hidden text-[12px] text-muted"
      >
        <span className="flex min-w-3.5 items-center gap-1.5 font-medium text-foreground">
          <LoaderCircle
            aria-hidden
            size={14}
            className="flex-none animate-spin motion-reduce:animate-none"
          />
          <span className={cn("truncate", wait && wait.kind !== "start" && "text-(--warn)")}>
            {wait ? <WaitText wait={wait} /> : t.autoRead.reading}
          </span>
        </span>
        <button
          type="button"
          aria-label={t.autoRead.cancelLabel}
          onClick={cancelRead}
          className="flex-none cursor-pointer text-(--accent-text) hover:underline"
        >
          {t.autoRead.cancel}
        </button>
        {/* Left out while it waits: the reason needs the room. */}
        {!wait && (
          <span className="flex min-w-0 shrink-[9999] items-center gap-x-3 overflow-hidden">
            {banners.map(({ banner, added, done }, index) => {
              const busy = !done && banners.slice(0, index).every(b => b.done)
              return (
                <span
                  key={banner}
                  className={cn("flex flex-none items-center gap-1", done && "text-foreground")}
                >
                  {done && <Check aria-hidden size={13} className="text-(--ok)" />}
                  {bannerName(banner)}
                  <span className="tabular">
                    {done || added > 0
                      ? t.autoRead.bannerAdded(added)
                      : busy
                        ? t.autoRead.pending
                        : ""}
                  </span>
                </span>
              )
            })}
          </span>
        )}
      </div>
    )
  }
  return (
    <div className="flex min-w-0 items-center gap-x-2.5 text-[12px] text-muted">
      {live > 0 && (
        <Tip
          content={t.autoRead.liveHint}
          className="flex flex-none items-center gap-1"
          tabIndex={0}
        >
          {t.autoRead.live(live)}
          <CircleHelp aria-hidden size={13} />
        </Tip>
      )}
      {autoRead ? (
        <>
          <span className="flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] px-2 text-(--ok)">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {t.autoRead.on}
          </span>
          <Tip content={t.autoRead.hint} className="flex items-center" tabIndex={0}>
            <CircleHelp aria-label={t.autoRead.hint} size={13} className="text-muted" />
          </Tip>
          {readAt !== null && <span>{t.autoRead.last(formatDateTime(readAt))}</span>}
        </>
      ) : (
        <span>{t.autoRead.off}</span>
      )}
      <button
        type="button"
        onClick={() => navigate("settings", "wishes")}
        className="cursor-pointer text-(--accent-text) hover:underline"
      >
        {t.autoRead.settings}
      </button>
    </div>
  )
}

export function NoticeBar({ uid }: { uid: number }) {
  const notice = useWishStore(s => s.notice)
  const masked = useAppearanceStore(s => s.maskUid)
  if (!notice) return null
  const lines = noticeLines(notice, uid, masked)
  return (
    <div
      role="status"
      className="glass flex items-center gap-2.5 rounded-[10px] border border-border bg-surface py-2 pr-2 pl-3.5 text-[13px]"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {lines.map((line, index) => (
          <span key={line} className={cn(index > 0 && "text-[12px] text-muted")}>
            {line}
          </span>
        ))}
      </span>
      {notice.kind === "export" && (
        <button
          type="button"
          onClick={() => void revealFile(notice.path).catch(() => {})}
          className={NOTICE_BUTTON}
        >
          {t.notice.reveal}
        </button>
      )}
      {notice.kind === "import" && notice.misfiled > 0 && <FixButton />}
      <button
        type="button"
        aria-label={t.notice.close}
        onClick={() => useWishStore.getState().setNotice(null)}
        className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-[6px] text-muted hover:bg-default/60"
      >
        <X aria-hidden size={15} />
      </button>
    </div>
  )
}

const NOTICE_BUTTON =
  "h-8 flex-none cursor-pointer rounded-[8px] border border-border px-3 text-[12px] hover:bg-default/60 disabled:cursor-default disabled:opacity-60"

/** Moves the records the import found on the wrong character banner to the right one. */
function FixButton() {
  const [busy, setBusy] = useState(false)
  const fix = async () => {
    setBusy(true)
    const store = useWishStore.getState()
    try {
      store.setNotice({ kind: "refiled", count: await store.refile() })
    } catch (error) {
      store.setNotice({
        kind: "error",
        message: text.withReason(t.notice.refileFailed, toBackendError(error).message),
      })
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" disabled={busy} onClick={() => void fix()} className={NOTICE_BUTTON}>
      {t.notice.fix}
    </button>
  )
}

function noticeLines(notice: WishNotice, uid: number, masked: boolean): string[] {
  switch (notice.kind) {
    case "import": {
      const lines: string[] = []
      for (const result of notice.results) {
        const ugc = result.ugcAdded + result.ugcKnown
        if (result.uid !== uid) {
          lines.push(
            t.notice.importedOther(shownUid(result.uid, masked), result.added + result.ugcAdded),
          )
          continue
        }
        if (ugc > 0) lines.unshift(t.notice.importedUgc(result.ugcAdded, result.ugcKnown))
        // A file of Miliastra Wonderland's records alone has no line of its own.
        if (result.added + result.known > 0 || ugc === 0) {
          lines.unshift(t.notice.imported(result.added, result.known))
        }
      }
      const unknown = notice.results.reduce((sum, r) => sum + r.unknownItems, 0)
      const otherBanners = notice.results.reduce((sum, r) => sum + r.otherBanners, 0)
      const unreadable = notice.results.reduce((sum, r) => sum + r.unreadable, 0)
      if (unknown > 0) lines.push(t.notice.unknownItems(unknown))
      if (otherBanners > 0) lines.push(t.notice.otherBanners(otherBanners))
      if (unreadable > 0) lines.push(t.notice.unreadable(unreadable))
      if (notice.results.some(r => r.gap)) lines.push(t.notice.gap)
      if (notice.misfiled > 0) lines.push(t.notice.misfiled(notice.misfiled))
      return lines
    }
    case "refiled":
      return [t.notice.refiled(notice.count)]
    case "export": {
      const file = notice.path.split(/[\\/]/).at(-1) ?? notice.path
      return [t.notice.exported(notice.count, file)]
    }
    case "error":
      return [notice.message]
  }
}
