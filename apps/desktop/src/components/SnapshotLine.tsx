// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Fragment, type ReactNode } from "react"
import { liveUid, shownTime } from "@/domain/accounts"
import { text } from "@/i18n"
import type { Snapshot } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { useCurrentSnapshot } from "@/stores/accountStore"
import { useCaptureStore } from "@/stores/captureStore"

const t = text.snapshot

/** When a page header says `snapshot` was read (see shownTime); null to say nothing. */
export function useSnapshotTime(snapshot: Snapshot | undefined) {
  const { snapshot: current, list, selected } = useCurrentSnapshot()
  const live = useCaptureStore(s => liveUid(s.status))
  if (!snapshot) return null
  // Another account's is its newest.
  return snapshot === current
    ? shownTime(snapshot, list, selected, live)
    : shownTime(snapshot, [snapshot], null, live)
}

type Props = {
  snapshot: Snapshot
  /** Said before the snapshot's time. */
  parts?: readonly ReactNode[] | undefined
}

/**
 * The gray line under a page's title, ending in the shown snapshot's time, amber for an older one.
 * It keeps its height with nothing to say, so the title stays as auto sync connects and drops.
 */
export function SnapshotLine({ snapshot, parts = [] }: Props) {
  const time = useSnapshotTime(snapshot)
  return (
    <span className="min-h-[18px] text-[12px] text-muted tabular">
      {parts.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts are a fixed list, never reordered.
        <Fragment key={i}>
          {i > 0 && " · "}
          {part}
        </Fragment>
      ))}
      {time && parts.length > 0 && " · "}
      {time && (
        <span className={cn(time.old && "text-(--warn)")}>
          {time.old ? t.older(time.at) : t.at(time.at)}
        </span>
      )}
    </span>
  )
}
