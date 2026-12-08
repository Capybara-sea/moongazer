// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import "./wishArchive.css"
import { Check, CircleHelp, LoaderCircle, X } from "lucide-react"
import { useMemo, useState } from "react"
import { Segmented } from "@/components/Segmented"
import { tagClass } from "@/components/Tag"
import { Tip } from "@/components/Tip"
import type { Account } from "@/domain/account"
import { summarizeUgc } from "@/domain/ugcWishes"
import type { PoolKey, PoolSummary, Pull, Tag, WishRecord } from "@/domain/wishes"
import { text } from "@/i18n"
import { type Snapshot, toBackendError } from "@/lib/backend"
import { revealFile } from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { formatDateTime, maskUid } from "@/lib/format"
import { navigate } from "@/lib/route"
import { useWishStore, type WishNotice } from "@/stores/wishStore"
import { ArchiveInventory } from "./ArchiveInventory"
import type { ArchiveKind } from "./archivePresentation"
import { FullRecords } from "./FullRecords"
import { fateOf, LUCK_TONES, poolHidden, TAG_TONES } from "./items"
import { PoolDisplay } from "./PoolDisplay"
import { PoolRow } from "./PoolRow"
import { ReadMenu } from "./ReadMenu"
import { bannerName } from "./readNotice"
import { UgcPoolRow } from "./UgcPoolRow"

const t = text.wishes
const TAGS: Tag[] = ["won", "guaranteed", "lost", "radiance"]

type Props = {
  uid: number
  name: string
  pulls: Record<PoolKey, Pull[]>
  records: readonly WishRecord[]
  pools: readonly PoolSummary[]
  snapshot: Snapshot | undefined
  account: Account | undefined
}

/** The records: how auto reading stands with the view's buttons, and each pool's row. */
export function RecordsView({ uid, name, records, pulls, pools, snapshot, account }: Props) {
  const hideEmpty = useWishStore(s => s.hideEmpty)
  const hideNovice = useWishStore(s => s.hideNovice)
  const [section, setSection] = useState<"overview" | ArchiveKind>("overview")
  const [full, setFull] = useState<PoolKey | "all" | null>(null)
  const shown = pools.filter(pool => !poolHidden(pool, hideEmpty, hideNovice))
  const hidden = pools.filter(pool => poolHidden(pool, hideEmpty, hideNovice))
  const fate = fateOf(pools, account, snapshot)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-0 flex-1">{snapshot && <AutoReadLine uid={uid} />}</div>
        <div className="flex flex-none items-center gap-2">
          <PoolDisplay pools={pools} uid={uid} name={name} records={records} />
          <ReadMenu uid={uid} />
        </div>
      </div>
      <NoticeBar uid={uid} />
      <div className="max-w-full overflow-x-auto [scrollbar-width:thin]">
        <Segmented
          label={t.archive.sections}
          value={section}
          onPick={setSection}
          className="w-fit"
          options={(["overview", "characters", "weapons"] as const).map(value => ({
            value,
            label: t.archive[value],
          }))}
        />
      </div>
      {section === "overview" ? (
        <>
          <div className="wish-archive-grid">
            {shown.map(pool => (
              <PoolRow
                key={pool.key}
                pool={pool}
                pulls={pulls[pool.key]}
                fate={fate}
                onOpen={() => setFull(pool.key)}
              />
            ))}
          </div>
          {hidden.length > 0 && (
            <button
              type="button"
              onClick={() => useWishStore.getState().setDisplayOpen(true)}
              className="mg-press h-7 cursor-pointer self-start rounded-[8px] px-2.5 font-medium text-[13px] text-muted transition-colors duration-200 ease-[ease] before:border before:border-(--field-border) before:border-dashed hover:text-foreground hover:before:border-(--field-hover) hover:before:bg-default/60 motion-reduce:transition-none"
            >
              {t.display.hidden(
                hidden.length,
                t.list(
                  hidden.map(
                    pool => t.pools[pool.key] + (pool.total === 0 ? t.display.emptyMark : ""),
                  ),
                ),
              )}
            </button>
          )}
          <UgcPools />
          <Legend />
        </>
      ) : (
        <ArchiveInventory records={records} kind={section} />
      )}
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

/** Whether the game's history is read by itself, and when it last was; with a read under way, how it goes. */
function AutoReadLine({ uid }: { uid: number }) {
  const autoRead = useWishStore(s => s.autoRead)
  const readAt = useWishStore(s => s.readAt)
  const progress = useWishStore(s => s.progress)
  if (autoRead === null) return null
  if (progress && progress.uid === uid) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted"
      >
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <LoaderCircle aria-hidden size={14} className="animate-spin motion-reduce:animate-none" />
          {t.autoRead.reading}
        </span>
        {progress.banners.map(({ banner, added, done }, index) => {
          const busy = !done && progress.banners.slice(0, index).every(b => b.done)
          return (
            <span key={banner} className={cn("flex items-center gap-1", done && "text-foreground")}>
              {done && <Check aria-hidden size={13} className="text-(--ok)" />}
              {bannerName(banner)}
              <span className="tabular">
                {done || added > 0 ? t.autoRead.bannerAdded(added) : busy ? t.autoRead.pending : ""}
              </span>
            </span>
          )
        })}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted">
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
        onClick={() => navigate("settings")}
        className="cursor-pointer text-(--accent-text) hover:underline"
      >
        {t.autoRead.settings}
      </button>
    </div>
  )
}

export function NoticeBar({ uid }: { uid: number }) {
  const notice = useWishStore(s => s.notice)
  if (!notice) return null
  const lines = noticeLines(notice, uid)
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

function noticeLines(notice: WishNotice, uid: number): string[] {
  switch (notice.kind) {
    case "import": {
      const lines: string[] = []
      for (const result of notice.results) {
        const ugc = result.ugcAdded + result.ugcKnown
        if (result.uid !== uid) {
          lines.push(t.notice.importedOther(maskUid(result.uid), result.added + result.ugcAdded))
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

/** Miliastra Wonderland's two pools, when the account has its records. */
function UgcPools() {
  const ugc = useWishStore(s => s.ugc)
  const pools = useMemo(() => summarizeUgc(ugc), [ugc])
  if (ugc.length === 0) return null
  return (
    <section aria-label={t.ugc.heading} className="flex flex-col gap-2.5">
      <h2 className="mt-1 font-medium text-[13px] text-muted">{t.ugc.heading}</h2>
      {pools.map(pool => (
        <UgcPoolRow key={pool.key} pool={pool} />
      ))}
    </section>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted">
      {TAGS.map(tag => (
        <span key={tag} className="flex items-center gap-1.5">
          <span className={tagClass(TAG_TONES[tag])}>{t.tags[tag]}</span>
          {t.tagNotes[tag]}
        </span>
      ))}
      <span aria-hidden className="h-3.5 w-px bg-(--separator)" />
      <span className="flex items-center gap-1.5">
        {t.legendNumber}
        {(["good", "fair", "bad"] as const).map(luck => (
          <span key={luck} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("h-3 w-2.5 rounded-[3px]", LUCK_TONES[luck])} />
            {t.luck[luck]}
          </span>
        ))}
      </span>
    </div>
  )
}
