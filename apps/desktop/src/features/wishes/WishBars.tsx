// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import "./wishBars.css"
import { Clock } from "lucide-react"
import { type CSSProperties, type ReactNode, useMemo } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { Tag } from "@/components/Tag"
import { useTip } from "@/components/Tip"
import type { Tag as PullTag } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatNumber } from "@/lib/format"
import { TAG_TONES } from "./items"
import type { CardPull } from "./poolCards"

const a = text.wishes.archive

/**
 * The pulls of one rank as bars of the wishes each took, newest first and
 * grouped by version, under the current run's. From Masterain98's pull request #15.
 */
export function WishBars({
  rank,
  rows,
  total,
  current,
  nominal,
  versions,
}: {
  rank: number
  /** Newest first. */
  rows: readonly CardPull[]
  total: number
  current: number
  nominal: number
  /** Groups the rows by their banner's version; Genshin Impact's pools only. */
  versions: boolean
}) {
  // A four-star interval can exceed ten when a five-star lands; imported gaps can also be long.
  // The scale takes the longest so no bar is clipped.
  const scale = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.pity), Math.max(nominal, current)),
    [rows, nominal, current],
  )
  const oldest = rows.at(-1)?.id
  const showEdge = total > 0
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
        leading={<Clock aria-hidden size={16} />}
      />
      {rows.length ? (
        <ol aria-label={a.newestFirst}>
          {rows.map((row, index) => (
            <li key={row.id}>
              {versions && row.version !== rows[index - 1]?.version && (
                <div className="wish-bars-version">
                  {row.version ? a.barVersion(row.version) : a.unknownVersion}
                </div>
              )}
              <BarRow
                name={row.name}
                date={formatDateTime(row.time)}
                count={row.pity}
                edge={row.id === oldest}
                scale={scale}
                tag={row.tag}
                leading={
                  <GameIcon
                    icon={row.icon}
                    label={row.name}
                    className={cn("size-[26px] rounded-[7px] text-[10px]", iconTone(rank))}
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
  const tip = useTip<HTMLDivElement>(date)
  return (
    <div {...tip.props} className="wish-bars-row" data-current={current || undefined}>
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
      {tip.bubble}
    </div>
  )
}
