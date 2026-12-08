// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import type { WishRecord } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { type ArchiveKind, archiveInventory } from "./archivePresentation"
import { itemView } from "./items"

export function ArchiveInventory({
  records,
  kind,
}: {
  records: readonly WishRecord[]
  kind: ArchiveKind
}) {
  const items = useMemo(() => archiveInventory(records, kind), [records, kind])
  const t = text.wishes.archive
  if (!items.length) return <p className="py-3 text-sm text-muted">{t.emptyInventory}</p>
  return (
    <ul className="wish-inventory-grid" aria-label={t[kind]}>
      {items.map(({ record, count }) => {
        const { name, icon } = itemView(record.itemId, record.name)
        return (
          <li
            key={record.itemId}
            className="glass flex min-w-0 items-center gap-2 rounded-[10px] border border-border bg-surface p-2"
          >
            <GameIcon
              icon={icon}
              label={name}
              className={cn("size-10 rounded-[8px]", iconTone(record.rank))}
            />
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-sm" title={name}>
                {name}
              </strong>
              <span className="text-xs text-muted">
                {record.rank ? text.wishes.full.star(record.rank) : t.unknown}
              </span>
            </div>
            <b className="text-sm tabular">×{formatNumber(count)}</b>
          </li>
        )
      })}
    </ul>
  )
}
