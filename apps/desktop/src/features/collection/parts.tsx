// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import type { ReactNode } from "react"
import { Bar } from "@/components/Bar"
import { Notice } from "@/components/Notice"
import { RollingNumber } from "@/components/RollingNumber"
import { Tip } from "@/components/Tip"
import { useEmptyBody } from "@/features/overview/emptyBody"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"
import { navigate } from "@/lib/route"
import { useCurrentAccount } from "@/stores/accountStore"
import { useSnapshotStore } from "@/stores/snapshotStore"

/** The collection's parts, by their name in #/collection/<part>, in the overview's order. */
export const PARTS = {
  achievements: "achievements",
  furnishings: "furnishings",
  anecdotes: "anecdotes",
  quests: "quests",
  arcana: "arcana",
  spincrystals: "spincrystals",
  cooking: "cooking",
  furnishingCodex: "furnishing-codex",
  fishing: "fishing",
} as const

type HeadProps = {
  title: string
  /** Beside the title. */
  extra?: ReactNode
  /** Said before the snapshot's time under the title. */
  line?: string[] | undefined
  /** On the right: the page's counts, or its toolbar. */
  children?: ReactNode
}

/** A collection page's title, a line under it ending in the snapshot's time, and what sits right. */
export function PageHead({ title, extra, line = [], children }: HeadProps) {
  const { snapshot } = useCurrentAccount()
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2.5">
          <h1 className="font-semibold text-[20px] leading-[1.3]">{title}</h1>
          {extra}
        </div>
        {snapshot && (
          <span className="text-[12px] text-muted tabular">
            {[...line, text.characters.snapshotAt(formatDateTime(snapshot.takenAt))].join(" · ")}
          </span>
        )}
      </div>
      {children && <div className="flex flex-wrap items-stretch gap-2.5">{children}</div>}
    </div>
  )
}

type StatProps = {
  label: ReactNode
  value: number | string
  /** Written "/ of" after the value. */
  of?: number
  unit?: string
  /** How full its bar is, 0 to 1; no bar when missing. */
  bar?: number
  gold?: boolean
  /** Shown when the pointer rests on it. */
  tip?: string | undefined
  /** Under the value in place of a bar. */
  children?: ReactNode
}

const STAT =
  "glass flex w-[150px] flex-col gap-0.5 rounded-[12px] border border-border bg-surface px-3 py-2"

/** One of a page's counts, small, beside its title; all of them one width, a row one height. */
export function HeadStat({ label, value, of, unit, bar, gold, tip, children }: StatProps) {
  const body = (
    <>
      <span className="text-[12px] text-muted">{label}</span>
      <span className={cn("font-semibold text-base tabular", gold && "text-(--gold-fg)")}>
        {typeof value === "number" ? (
          <RollingNumber value={value} />
        ) : (
          <RollingNumber text={value} />
        )}
        {(of !== undefined || unit) && (
          <span className="font-normal text-[13px] text-muted">
            {of !== undefined && ` / ${formatNumber(of)}`}
            {unit && ` ${unit}`}
          </span>
        )}
      </span>
      {/* At the bottom, so the bars of a row line up when a label takes two lines. */}
      {(bar !== undefined || children) && (
        <div className="mt-auto pt-1">
          {bar !== undefined && <Bar value={bar} tone={gold ? "gold" : "accent"} className="h-1" />}
          {children}
        </div>
      )}
    </>
  )
  return tip ? (
    <Tip as="div" content={tip} className={STAT}>
      {body}
    </Tip>
  ) : (
    <div className={STAT}>{body}</div>
  )
}

/** A filter chip's "done/total", green when all are done. */
export function ChipCount({
  done,
  total,
  pressed,
}: {
  done: number
  total: number
  pressed: boolean
}) {
  return (
    <span
      className={cn(
        "font-normal text-[12px] tabular",
        pressed
          ? "text-accent-foreground/92"
          : done === total && total > 0
            ? "text-(--ok)"
            : "text-muted",
      )}
    >
      {formatNumber(done)}/{formatNumber(total)}
    </span>
  )
}

/** "‹ Collection" above a part's title, back to the overview of the collection. */
export function BackLink() {
  return (
    <button
      type="button"
      onClick={() => navigate("collection")}
      className="cursor-pointer self-start text-(--accent-text) text-[13px] hover:underline"
    >
      {text.collection.back}
    </button>
  )
}

/**
 * Why the collection pages have nothing to show, as the other account pages
 * say it: the list failed, there are no snapshots, only a summary is kept or
 * the export failed to read.
 */
export function AccountNotices() {
  const snapshots = useSnapshotStore(s => s.snapshots)
  const loadError = useSnapshotStore(s => s.loadError)
  const emptyBody = useEmptyBody()
  const { snapshot, entry } = useCurrentAccount()
  return (
    <>
      {loadError && !snapshots && (
        <Notice tone="err" title={text.overview.loadFailed} detail={loadError} />
      )}
      {snapshots?.length === 0 && <Notice title={text.overview.emptyTitle} detail={emptyBody} />}
      {snapshot && (!snapshot.hasRaw || entry?.status === "summaryOnly") && (
        <Notice title={text.snapshot.summaryOnly} />
      )}
      {entry?.status === "failed" && (
        <Notice tone="err" title={text.snapshot.loadFailed} detail={entry.message} />
      )}
    </>
  )
}

type InfoProps = {
  /** The trigger's content and its look. */
  trigger: ReactNode
  triggerClassName: string
  /** Read out for the trigger where it shows no text, and the dialog's name. */
  label: string
  children: ReactNode
}

/** A button that opens a short explanation under it. */
export function InfoPopover({ trigger, triggerClassName, label, children }: InfoProps) {
  return (
    <Popover>
      <Button variant="ghost" aria-label={label} className={triggerClassName}>
        {trigger}
      </Button>
      <Popover.Content
        placement="bottom start"
        offset={6}
        className="pop w-[400px] max-w-[calc(100vw-32px)]"
      >
        <Popover.Dialog
          aria-label={label}
          className="pop-pad gap-2 p-4 text-[13px] leading-[1.6] outline-none"
        >
          {children}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
