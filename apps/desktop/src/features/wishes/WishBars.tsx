// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import "./wishBars.css"
import { ChevronLeft, ChevronRight, Hourglass } from "lucide-react"
import { type CSSProperties, type ReactNode, useMemo, useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import { type UgcPull, ugcItem } from "@/domain/ugcWishes"
import { bannerOf, type Pull, type Tag as PullTag } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"
import { PAGE_SIZE } from "./archivePresentation"
import { itemView, TAG_TONES } from "./items"

type Hit = Pick<Pull, "id" | "time" | "pity">
type Item = { name: string; icon?: string; tag?: PullTag; version?: string }
const a = text.wishes.archive

export function wishBarItem(pull: Pull): Item {
  const item = itemView(pull.itemId, pull.name)
  return {
    ...item,
    name: !pull.itemId && !pull.name ? a.unknown : item.name,
    tag: pull.tag,
    version: bannerOf(pull)?.version,
  }
}

export function odeBarItem(pull: UgcPull): Item {
  const item = ugcItem(pull.itemId)
  return {
    name: item?.name || pull.name || (pull.itemId ? String(pull.itemId) : a.unknown),
    icon: item?.icon,
  }
}

/** The rows are the client's newest-first arrivals, not reconstructed from banner dates. */
export function WishBars<T extends Hit>({
  rank,
  rows,
  total,
  current,
  nominal,
  itemOf,
}: {
  rank: number
  rows: readonly T[]
  total: number
  current: number
  nominal: number
  itemOf: (pull: T) => Item
}) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const shown = Math.min(page, pages - 1)
  // A four-star interval can exceed ten when a five-star lands; imported gaps can also be long.
  // Keep the reference stable across pages without clipping an observed value.
  const scale = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.pity), Math.max(nominal, current)),
    [rows, nominal, current],
  )
  const start = shown * PAGE_SIZE
  const visible = rows.slice(start, start + PAGE_SIZE).map(row => ({ row, item: itemOf(row) }))
  const oldest = rows.at(-1)?.id
  const showEdge = total > 0 && (!rows.length || visible.some(({ row }) => row.id === oldest))
  return (
    <section
      className="wish-bars"
      data-rank={rank}
      aria-label={a.bars}
      style={
        {
          "--wish-count-width": `${Math.max(4, formatNumber(scale).length + 1)}ch`,
        } as CSSProperties
      }
    >
      <div className="wish-bars-heading">
        <span>{a.intervals}</span>
        <span>{a.barScale(scale)}</span>
      </div>
      <BarRow
        name={a.currentInterval}
        count={total ? current : undefined}
        edge={total > 0 && !rows.length}
        scale={scale}
        current
        leading={<Hourglass aria-hidden size={15} strokeWidth={1.65} />}
      />
      {rows.length ? (
        <ol aria-label={a.newestFirst}>
          {visible.map(({ row, item }, index) => (
            <li key={row.id}>
              {item.version !== visible[index - 1]?.item.version && (
                <div className="wish-bars-version">
                  {item.version ? a.barVersion(item.version) : a.unknownVersion}
                </div>
              )}
              <BarRow
                name={item.name}
                date={formatDateTime(row.time)}
                count={row.pity}
                edge={row.id === oldest}
                scale={scale}
                tag={item.tag}
                leading={
                  <GameIcon
                    icon={item.icon}
                    label={item.name}
                    className={cn("size-7 rounded-[7px] text-[11px]", iconTone(rank))}
                  />
                }
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="wish-bars-empty">
          {rank === 5 ? text.wishes.row.none5 : text.wishes.row.none4}
        </p>
      )}
      {pages > 1 && (
        <div className="wish-archive-pages">
          <button
            type="button"
            aria-label={a.previous}
            disabled={!shown}
            onClick={() => setPage(shown - 1)}
          >
            <ChevronLeft aria-hidden size={15} />
          </button>
          <span role="status">
            {shown + 1} / {pages}
          </span>
          <button
            type="button"
            aria-label={a.next}
            disabled={shown + 1 === pages}
            onClick={() => setPage(shown + 1)}
          >
            <ChevronRight aria-hidden size={15} />
          </button>
        </div>
      )}
      {showEdge && <p className="wish-bars-edge">{a.intervalEdge}</p>}
    </section>
  )
}

function BarRow({
  name,
  date,
  count,
  edge,
  scale,
  current = false,
  tag,
  leading,
}: {
  name: string
  date?: string
  count?: number
  edge: boolean
  scale: number
  current?: boolean
  tag?: PullTag
  leading: ReactNode
}) {
  return (
    <div className="wish-bars-row" data-current={current || undefined} title={date}>
      <span className="wish-bars-icon" aria-hidden="true">
        {leading}
      </span>
      <div className="wish-bars-detail">
        <div className="wish-bars-name">
          <strong>{name}</strong>
          {tag && (
            <Tag small {...TAG_TONES[tag]}>
              {text.wishes.tags[tag]}
            </Tag>
          )}
        </div>
        <span className="wish-bars-track" aria-hidden="true">
          <i style={{ width: `${((count ?? 0) / scale) * 100}%` }} />
        </span>
      </div>
      <span className="wish-bars-count">
        {count === undefined ? (
          text.number.missing
        ) : (
          <>
            {edge && "≥"}
            {formatNumber(count)}
            <span className="sr-only"> {text.wishes.row.pulls}</span>
          </>
        )}
      </span>
      {date && <span className="sr-only">{date}</span>}
    </div>
  )
}
