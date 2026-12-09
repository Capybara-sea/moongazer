// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlignLeft, ChartColumn, ChartPie, LayoutGrid, List, TableProperties } from "lucide-react"
import { useMemo, useState } from "react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { Segmented } from "@/components/Segmented"
import { Tag } from "@/components/Tag"
import { Tip, useTip } from "@/components/Tip"
import { ViewToggle } from "@/components/ViewToggle"
import { luckOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatNumber } from "@/lib/format"
import type { CardStat, CardView } from "@/stores/poolCardStore"
import { ongoingInterval, presentPool } from "./archivePresentation"
import { LUCK_TEXT, LUCK_TONES, TAG_TONES } from "./items"
import { PullTip } from "./PullTip"
import type { CardPull, PoolCardModel } from "./poolCards"
import { RadianceBadge } from "./RadianceBadge"
import { WishBars } from "./WishBars"
import { WishSequence } from "./WishSequence"

const t = text.wishes
const c = t.card

const RANK_FILL: Record<number, string> = {
  5: "var(--gold-fg)",
  4: "var(--purple-fg)",
  3: "color-mix(in srgb, var(--muted) 45%, transparent)",
  2: "color-mix(in srgb, var(--muted) 28%, transparent)",
}

const pct = (value: number, of: number) => Math.min(100, (value / of) * 100)
const rounded = (value: number | undefined) =>
  value === undefined ? text.number.missing : value.toFixed(2)

type Props = {
  card: PoolCardModel
  view: CardView
  stat: CardStat
  onView: (view: CardView) => void
  onStat: (stat: CardStat) => void
  /** Opens the pool's full records; none for Miliastra Wonderland's. */
  onFull?: () => void
}

/** One pool's card: the wishes made, the pity, the numbers and the top-rank pulls in one of three views. */
export function PoolCard({ card, view, stat, onView, onStat, onFull }: Props) {
  const top = c.rank(card.top)
  const range =
    card.first !== undefined && card.last !== undefined
      ? t.row.range(formatDate(card.first), formatDate(card.last))
      : t.row.empty
  const views = [
    { value: "list" as const, label: c.views.list, icon: List },
    { value: "grid" as const, label: c.views.grid, icon: LayoutGrid },
    { value: "bar" as const, label: c.views.bar, icon: AlignLeft },
  ]
  return (
    <section
      aria-label={card.name}
      className="glass flex h-full min-w-0 flex-col overflow-hidden rounded-[14px] border border-border bg-surface"
    >
      <div className="flex h-12 flex-none items-center gap-1.5 border-(--separator) border-b pr-1.5 pl-4">
        <h2 className="min-w-0 flex-none truncate font-semibold text-[15px]">{card.name}</h2>
        <span className="min-w-0 flex-1 truncate text-[11px] text-muted tabular">{range}</span>
        {onFull && <FullButton onPress={onFull} />}
        <ViewToggle label={c.viewLabel(card.name)} value={view} options={views} onChange={onView} />
      </div>

      <div className="flex flex-none flex-col gap-2.5 border-(--separator) border-b px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="flex items-baseline gap-1.5 font-semibold text-[44px] leading-none tabular">
            <RollingNumber value={card.total} />
            <small className="font-medium text-[14px] text-muted">{t.row.pulls}</small>
          </div>
          {(card.chips.length > 0 || card.radiance) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {card.chips.map(chip => (
                <Tip
                  key={chip.label}
                  content={chip.tip}
                  className="pool-head-tag"
                  data-tone={chip.tone}
                >
                  {chip.label}
                </Tip>
              ))}
              {card.radiance && <RadianceBadge value={card.radiance} />}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 tabular">
          <PityBar
            label={card.novice ? t.row.made : c.since(top)}
            value={card.pity}
            of={card.of}
            fill={card.top === 5 ? "var(--deck-gold)" : "var(--deck-purple)"}
            on={card.top === 5 ? "#4f3422" : "#fff"}
            tone={card.top === 5 ? "text-(--gold-fg)" : "text-(--purple-fg)"}
          />
          <PityBar
            label={c.since(c.rank(card.second.rank))}
            value={card.second.pity}
            of={card.second.of}
            fill={card.second.rank === 4 ? "var(--deck-purple)" : "var(--deck-blue)"}
            on="#fff"
            tone={card.second.rank === 4 ? "text-(--purple-fg)" : "text-(--accent-text)"}
          />
        </div>
      </div>

      <div className="flex flex-none flex-col gap-2.5 border-(--separator) border-b px-4 py-3.5">
        <Segmented
          label={c.statLabel(card.name)}
          value={stat}
          onPick={onStat}
          className="grid grid-cols-2"
          options={[
            { value: "stats", label: <SegLabel icon={ChartColumn} text={c.stats} /> },
            { value: "ratio", label: <SegLabel icon={ChartPie} text={c.ratio} /> },
          ]}
        />
        {stat === "stats" ? <Stats card={card} top={top} /> : <Ratio card={card} />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]">
        {card.total === 0 ? (
          <p className="px-4 py-5 text-center text-[12px] text-muted">{c.none(top)}</p>
        ) : view === "list" ? (
          <SequenceView card={card} top={top} />
        ) : (
          <RankedView card={card} view={view} />
        )}
      </div>
    </section>
  )
}

function FullButton({ onPress }: { onPress: () => void }) {
  const tip = useTip<HTMLButtonElement>(c.full)
  return (
    <button
      {...tip.props}
      type="button"
      aria-label={c.full}
      onClick={onPress}
      className="flex size-9 flex-none cursor-pointer items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-default/60 hover:text-foreground motion-reduce:transition-none"
    >
      <TableProperties aria-hidden size={16} />
      {tip.bubble}
    </button>
  )
}

function SegLabel({ icon: Icon, text }: { icon: typeof List; text: string }) {
  return (
    <span className="flex items-center justify-center gap-1.5">
      <Icon aria-hidden size={14} />
      {text}
    </span>
  )
}

type PityProps = {
  label: string
  value: number
  /** The wishes it comes within; none draws no fill. */
  of?: number
  fill: string
  /** The text over the fill. */
  on: string
  /** The number's color over the track. */
  tone: string
}

/** A pity as a bar whose label and number change color where the fill runs under them. */
function PityBar({ label, value, of, fill, on, tone }: PityProps) {
  const width = of === undefined ? 0 : pct(value, of)
  return (
    <div className="pool-deck__pbox">
      {width > 0 && (
        <i aria-hidden style={{ width: `${width}%`, background: fill }}>
          <em style={{ width: `${10000 / width}%`, color: on }}>
            {label}
            <b>{value}</b>
          </em>
        </i>
      )}
      <span>{label}</span>
      <b className={tone}>{value}</b>
    </div>
  )
}

function Stats({ card, top }: { card: PoolCardModel; top: string }) {
  const pities = card.tops.map(pull => pull.pity)
  const worst = pities.length > 0 ? Math.max(...pities) : undefined
  const best = pities.length > 0 ? Math.min(...pities) : undefined
  const items: { label: string; value: string; tone?: string }[] = [
    { label: c.average(top), value: rounded(card.average) },
  ]
  if (card.event) items.push({ label: c.averageUp, value: rounded(card.averageUp) })
  items.push(
    {
      label: c.worst,
      value: worst === undefined ? text.number.missing : String(worst),
      tone: worst === undefined ? undefined : LUCK_TEXT[luckOf(worst, card.of)],
    },
    {
      label: c.best,
      value: best === undefined ? text.number.missing : String(best),
      tone: best === undefined ? undefined : LUCK_TEXT[luckOf(best, card.of)],
    },
  )
  return (
    <div
      className="grid gap-1.5 tabular"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map(item => (
        <div
          key={item.label}
          className="flex h-14 flex-col justify-center gap-0.5 overflow-hidden rounded-[8px] bg-surface-secondary px-2.5"
        >
          <span className="truncate text-[11px] text-muted">{item.label}</span>
          <b className={cn("whitespace-nowrap font-semibold text-[15px]", item.tone)}>
            {item.value}
            <small className="font-normal text-[11px] text-muted"> {t.row.pulls}</small>
          </b>
        </div>
      ))}
    </div>
  )
}

function Ratio({ card }: { card: PoolCardModel }) {
  const rate = (count: number) => (card.total > 0 ? t.row.rate(count / card.total) : "")
  return (
    <div className="flex h-14 flex-col justify-center gap-2.5 rounded-[8px] bg-surface-secondary px-3 tabular">
      <div
        role="img"
        aria-label={t.list(card.counts.map(r => `${c.rank(r.rank)} ${rate(r.count)}`))}
        className="flex h-2 gap-0.5 overflow-hidden rounded-[4px]"
      >
        {card.counts.map(r => (
          <i
            key={r.rank}
            className="min-w-[3px]"
            style={{
              flex: `${card.total > 0 ? r.count / card.total : 0} 1 0`,
              background: RANK_FILL[r.rank],
            }}
          />
        ))}
      </div>
      <div aria-hidden className="flex justify-between gap-2 whitespace-nowrap text-[12px]">
        {card.counts.map(r => (
          <span key={r.rank} className="flex items-center gap-1.5">
            <i className="size-2 rounded-[2px]" style={{ background: RANK_FILL[r.rank] }} />
            <span className="text-muted">{c.rank(r.rank)}</span>
            <b className="font-semibold">{formatNumber(r.count)}</b>
            <small className="text-[11px] text-muted">{rate(r.count)}</small>
          </span>
        ))}
      </div>
    </div>
  )
}

function SequenceView({ card, top }: { card: PoolCardModel; top: string }) {
  const data = useMemo(() => presentPool(card.pulls, card.top), [card.pulls, card.top])
  return (
    <WishSequence
      data={data}
      pulls={card.pulls}
      top={card.top}
      of={card.of}
      label={c.listLabel(card.name, top)}
      currentLabel={card.novice ? t.row.made : c.afterLast(top)}
    />
  )
}

/** The grid or the bars, of the top rank or the one below. */
function RankedView({ card, view }: { card: PoolCardModel; view: "grid" | "bar" }) {
  const [second, setSecond] = useState(false)
  const both = card.seconds.length > 0 || card.top === 5
  const showSecond = both && second
  const rank = showSecond ? card.second.rank : card.top
  const rows = showSecond ? card.seconds : card.tops
  const of = showSecond ? (card.second.of ?? 10) : card.of
  const current =
    rank === card.top
      ? card.pity
      : card.group === "ugc"
        ? card.second.pity
        : ongoingInterval(card.pulls, rank)
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-3">
      {both && (
        <Segmented
          label={t.row.rarityLabel(card.name)}
          value={showSecond ? "second" : "top"}
          onPick={value => setSecond(value === "second")}
          options={[
            { value: "top", label: c.rank(card.top) },
            { value: "second", label: c.rank(card.second.rank) },
          ]}
        />
      )}
      {view === "bar" ? (
        <WishBars
          key={rank}
          rank={rank}
          rows={rows}
          current={current}
          total={card.total}
          nominal={of}
          versions={card.group === "genshin"}
        />
      ) : rows.length > 0 ? (
        <ul
          aria-label={c.listLabel(card.name, c.rank(rank))}
          className="grid w-full grid-cols-6 gap-x-1.5 gap-y-2.5"
        >
          {rows.map(pull => (
            <GridItem
              key={pull.id}
              pull={pull}
              of={of}
              top={rank === card.top}
              tagged={card.event}
            />
          ))}
        </ul>
      ) : (
        <p className="wish-archive-empty">{rank === 5 ? t.row.none5 : t.row.none4}</p>
      )}
    </div>
  )
}

/** A pull in the grid: its icon, name and wishes, and an event banner's tag. From Masterain98's pull request #15. */
function GridItem({
  pull,
  of,
  top,
  tagged,
}: {
  pull: CardPull
  of: number
  top: boolean
  tagged: boolean
}) {
  return (
    <Tip
      as="li"
      tabIndex={0}
      content={<PullTip name={pull.name} time={pull.time} />}
      className="wish-grid-item"
    >
      <GameIcon
        icon={pull.icon}
        label={pull.name}
        className={cn("aspect-square w-full rounded-[8px] text-[13px]", iconTone(pull.rank))}
      />
      <span className="wish-grid-name">{pull.name}</span>
      <span
        className={cn(
          "min-w-8 rounded-[6px] px-1.5 text-center font-semibold text-[13px] leading-5 tabular",
          top ? LUCK_TONES[luckOf(pull.pity, of)] : "bg-(--purple-bg)",
        )}
      >
        {pull.pity}
      </span>
      {tagged && top && pull.tag ? (
        <Tag small {...TAG_TONES[pull.tag]}>
          {t.tags[pull.tag]}
        </Tag>
      ) : (
        tagged && top && <span className="h-[15px]" />
      )}
    </Tip>
  )
}
