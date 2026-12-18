// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useMemo } from "react"
import { Delta } from "@/components/Delta"
import { GameIcon } from "@/components/GameIcon"
import { CARD_CLICK } from "@/components/Panel"
import { iconTone } from "@/components/RarityChip"
import { useTip } from "@/components/Tip"
import { buildBuckets } from "@/domain/trend"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber, signedDelta } from "@/lib/format"
import { useNow } from "@/lib/useNow"
import { useMaterialHistory } from "./history"
import { CardBody } from "./MaterialCard"
import type { MaterialRow } from "./order"
import { PinButton } from "./PinButton"

const t = text.materials

/** How long a tip stays open before it reads. */
const READ_AFTER_MS = 300

/** The days a tile's tip draws. */
const TIP_DAYS = 30

type Props = {
  row: MaterialRow
  /** Opens the item's trend. */
  onOpen: (key: string) => void
  /** Null for an account without a UID, whose pins could not be kept. */
  pinned: boolean | null
  onPin: (key: string) => void
}

/**
 * One material as the wishes page's grid draws a pull: the icon on its
 * rarity's colors, then its name, and its count with the change since the
 * previous snapshot. Its tip is the pinned card's; the tile opens its trend.
 * The pin, in the icon's top right corner, shows on hover and stays on a
 * pinned one.
 */
export function MaterialTile({ row, onOpen, pinned, onPin }: Props) {
  const { key, name, icon, rarity, count, change } = row
  const tip = useTip<HTMLButtonElement>(<TileTip row={row} />, "w-[240px] gap-2 py-2.5")
  return (
    // Tiles out of view skip layout and paint, as the artifact cards do.
    <li
      data-glide
      className="group relative [contain-intrinsic-size:auto_118px] [content-visibility:auto]"
    >
      <button
        type="button"
        aria-haspopup="dialog"
        {...tip.props}
        onClick={() => onOpen(key)}
        className={cn(
          "flex w-full flex-col items-center gap-0.5 rounded-[10px] border border-transparent p-1",
          CARD_CLICK,
          // Inside: the item's paint containment would cut a ring drawn outside it.
          "focus-visible:-outline-offset-2",
        )}
      >
        {/* Hidden: the name below says the same. */}
        <span aria-hidden className="w-full">
          <GameIcon
            icon={icon}
            label={name}
            className={cn("aspect-square w-full rounded-[8px] text-[20px]", iconTone(rarity))}
          />
        </span>
        <span className="w-full truncate text-center text-[11px] text-muted">{name}</span>
        {/* A long count pushes the change to a line of its own. */}
        <span className="tabular flex max-w-full flex-wrap items-baseline justify-center gap-x-1 whitespace-nowrap leading-5">
          <span className="font-semibold text-[13px]">{formatNumber(count)}</span>
          {change !== undefined && change !== 0 && (
            <Delta signed={signedDelta(change)} className="text-[11px]" />
          )}
        </span>
        {tip.bubble}
      </button>
      {pinned !== null && (
        <PinButton
          pinned={pinned}
          onPress={() => onPin(key)}
          className="top-[5px] right-[5px]"
          // No backing, not even on hover: a shadow keeps it apart from the icon's colors.
          tone={cn(
            "drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)] [--button-bg-hover:transparent] [--button-bg-pressed:transparent]",
            pinned ? "text-white" : "text-white/85 hover:text-white",
          )}
        />
      )}
    </li>
  )
}

/**
 * The tile as a pinned card shows it, its recent days once read: mounted only
 * while the tip is open, so a tile reads its history on hover, not with the
 * page.
 */
function TileTip({ row }: { row: MaterialRow }) {
  const keys = useMemo(() => [row.key], [row.key])
  // A pointer passing over a row of tiles opens each tip at once: only the one it stops on reads.
  const history = useMaterialHistory(keys, READ_AFTER_MS)
  const now = useNow()
  const series = history.status === "ready" ? history.points.get(row.key) : undefined
  const buckets = useMemo(
    () => (series ? buildBuckets(series, "day", TIP_DAYS, now) : undefined),
    [series, now],
  )
  const note =
    history.status === "reading"
      ? t.trendReading
      : history.status === "failed"
        ? t.trendFailed
        : history.exports === 0
          ? t.trendEmpty
          : undefined
  return <CardBody row={row} trend={buckets} note={note} />
}
