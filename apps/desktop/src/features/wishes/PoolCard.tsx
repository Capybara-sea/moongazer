// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  AlignLeft,
  ChartColumn,
  ChartPie,
  Clock,
  LayoutGrid,
  List,
  TableProperties,
} from "lucide-react"
import { GameIcon } from "@/components/GameIcon"
import { iconTone } from "@/components/RarityChip"
import { RollingNumber } from "@/components/RollingNumber"
import { Segmented } from "@/components/Segmented"
import { Tag, tagClass } from "@/components/Tag"
import { Tip, useTip } from "@/components/Tip"
import { ViewToggle } from "@/components/ViewToggle"
import { type Luck, luckOf } from "@/domain/wishes"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDate, formatDateTime, formatNumber } from "@/lib/format"
import type { CardStat, CardView } from "@/stores/poolCardStore"
import { TAG_TONES } from "./items"
import { PullTip } from "./PullTip"
import type { CardRow, CardTick, PoolCardModel } from "./poolCards"

const t = text.wishes
const c = t.card

const LUCK_TEXT: Record<Luck, string> = {
  good: "text-(--ok)",
  fair: "text-(--warn)",
  bad: "text-(--err)",
}
const fade = (color: string) =>
  `linear-gradient(90deg, color-mix(in srgb, var(${color}) 14%, transparent), color-mix(in srgb, var(${color}) 68%, transparent))`
const LUCK_FADE: Record<Luck, string> = {
  good: fade("--ok"),
  fair: fade("--warn"),
  bad: fade("--err"),
}

/** The rule's marks along the wishes to the top rank. */
const SCALES: Record<number, number[]> = {
  20: [1, 5, 10, 15, 20],
  70: [1, 10, 20, 30, 40, 50, 60, 70],
  80: [1, 15, 30, 45, 60, 80],
  90: [1, 15, 30, 45, 60, 75, 90],
}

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
        <h2 className="min-w-0 flex-1 truncate font-semibold text-[15px]">{card.name}</h2>
        {onFull && <FullButton onPress={onFull} />}
        <ViewToggle label={c.viewLabel(card.name)} value={view} options={views} onChange={onView} />
      </div>

      <div className="flex flex-none flex-col gap-2.5 border-(--separator) border-b px-4 py-3.5">
        <div className="flex items-baseline gap-1.5 font-semibold text-[44px] leading-none tabular">
          <RollingNumber value={card.total} />
          <small className="font-medium text-[14px] text-muted">{t.row.pulls}</small>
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
        <div className="flex min-h-5 flex-wrap items-center gap-1.5">
          {card.chips.map(chip => (
            <Tip key={chip.label} content={chip.tip} className={tagClass(chip.tone)}>
              {chip.label}
            </Tip>
          ))}
          <span className="ml-auto text-[11px] text-muted tabular">{range}</span>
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

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        {card.rows.length === 0 && card.current.length === 0 ? (
          <p className="px-4 py-5 text-center text-[12px] text-muted">{c.none(top)}</p>
        ) : view === "list" ? (
          <ListView card={card} top={top} />
        ) : card.rows.length === 0 ? (
          <p className="px-4 py-5 text-center text-[12px] text-muted">{c.none(top)}</p>
        ) : view === "grid" ? (
          <GridView card={card} top={top} />
        ) : (
          <BarView card={card} top={top} />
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
  const pities = card.rows.map(row => row.pity)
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

function Ticks({ ticks, of, fill }: { ticks: readonly CardTick[]; of: number; fill?: string }) {
  return ticks.map(tick => (
    <Tip
      key={tick.id}
      className="pool-deck__tick"
      style={{ left: `${pct(tick.at, of)}%`, background: fill }}
      content={
        <span className="flex flex-col tabular">
          <b className="font-semibold text-(--purple-fg)">{tick.name}</b>
          <span className="text-muted">{c.tick(tick.at, tick.gap)}</span>
          <span className="text-muted">{formatDateTime(tick.time)}</span>
        </span>
      }
    />
  ))
}

function ListView({ card, top }: { card: PoolCardModel; top: string }) {
  const scale = SCALES[card.of] ?? [1, card.of]
  return (
    <>
      <div
        aria-hidden
        className="flex justify-between px-[18px] pt-2 text-[10px] text-muted tabular"
      >
        {scale.map(mark => (
          <span key={mark}>{mark}</span>
        ))}
      </div>
      <ol aria-label={c.listLabel(card.name, top)} className="flex flex-col py-1.5">
        <li className="flex flex-col gap-1.5 border-(--separator) border-b px-4 py-2">
          <div className="flex items-center gap-2 text-[13px]">
            <Clock aria-hidden size={16} className="text-muted" />
            <span className="text-muted">{card.novice ? t.row.made : c.afterLast(top)}</span>
            <span className="ml-auto font-semibold text-[14px] tabular">
              {card.pity}
              <small className="ml-0.5 font-normal text-[11px] text-muted">{t.row.pulls}</small>
            </span>
          </div>
          <div className="pool-deck__rule">
            <i style={{ width: `${pct(card.pity, card.of)}%`, ["--n" as string]: card.pity }} />
            <Ticks ticks={card.current} of={card.of} />
          </div>
        </li>
        {card.rows.map(row => (
          <ListRow key={row.id} row={row} card={card} />
        ))}
      </ol>
    </>
  )
}

function ListRow({ row, card }: { row: CardRow; card: PoolCardModel }) {
  const width = pct(row.pity, card.of)
  const lost = card.event && row.tag === "lost"
  const four = row.rank === 4
  const color = four ? "var(--purple-fg)" : "var(--gold-fg)"
  const tail = Math.min(width, 8)
  return (
    <li className="flex flex-col gap-1.5 border-(--separator) border-b px-4 py-2 last:border-b-0">
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <Tip
          content={<PullTip name={row.name} time={row.time} />}
          className="flex min-w-0 items-center gap-2"
        >
          <GameIcon
            icon={row.icon}
            label={row.name}
            className={cn("size-[26px] rounded-[7px] text-[10px]", iconTone(row.rank))}
          />
          <span className="truncate">{row.name}</span>
        </Tip>
        <span className="ml-auto flex items-center gap-1">
          <PullTag row={row} card={card} />
          <span
            className={cn(
              "w-10 text-right font-semibold text-[14px] tabular",
              LUCK_TEXT[luckOf(row.pity, card.of)],
            )}
          >
            {row.pity}
            <small className="ml-0.5 font-normal text-[11px] text-muted">{t.row.pulls}</small>
          </span>
        </span>
      </div>
      <div className="pool-deck__rule">
        <i style={{ width: `${width}%`, ["--n" as string]: row.pity }} />
        <Ticks
          ticks={row.ticks}
          of={card.of}
          fill={card.group === "ugc" ? "var(--purple-fg)" : undefined}
        />
        <b
          className="pool-deck__tail"
          style={{
            left: `${width - tail}%`,
            width: `${tail}%`,
            background: `linear-gradient(90deg, transparent, color-mix(in srgb, ${color} ${lost ? 30 : 55}%, transparent))`,
          }}
        />
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className={cn("pool-deck__star", four ? "is-four" : lost ? "is-lost" : "is-up")}
          style={{ left: `${width}%` }}
        >
          <path d="M12 2.5c.6 5 4 8.4 9 9.5-5 1.1-8.4 4.5-9 9.5-.6-5-4-8.4-9-9.5 5-1.1 8.4-4.5 9-9.5z" />
        </svg>
      </div>
    </li>
  )
}

/** An event banner's five-star's tag, with what it means on hover. */
function PullTag({ row, card }: { row: CardRow; card: PoolCardModel }) {
  if (!card.event || !row.tag) return null
  // As in the prototype: a won pull, captured by Radiance or not, is a gold "UP"; the note still tells which.
  const won = row.tag === "won" || row.tag === "radiance"
  return (
    <Tip
      content={t.tagNotes[row.tag]}
      className={tagClass({ ...(won ? { tone: "gold" } : TAG_TONES[row.tag]), small: true })}
    >
      {won ? c.up : t.tags[row.tag]}
    </Tip>
  )
}

function GridView({ card, top }: { card: PoolCardModel; top: string }) {
  return (
    <ol
      aria-label={c.listLabel(card.name, top)}
      className="grid grid-cols-6 gap-1.5 px-4 py-3 tabular"
    >
      {card.rows.map(row => (
        <Tip
          key={row.id}
          as="li"
          content={<PullTip name={row.name} time={row.time} />}
          className="relative flex flex-col gap-0.5"
        >
          <GameIcon
            icon={row.icon}
            label={row.name}
            className={cn("aspect-square w-full rounded-[10px] text-[13px]", iconTone(row.rank))}
          />
          {card.event && row.tag === "lost" && (
            <Tag small outline className="absolute top-[3px] right-[3px] bg-surface">
              {t.tags.lost}
            </Tag>
          )}
          <b
            className={cn(
              "text-center font-semibold text-[12px] leading-5",
              LUCK_TEXT[luckOf(row.pity, card.of)],
            )}
          >
            {row.pity}
          </b>
        </Tip>
      ))}
    </ol>
  )
}

function BarView({ card, top }: { card: PoolCardModel; top: string }) {
  return (
    <ol aria-label={c.listLabel(card.name, top)} className="flex flex-col gap-1 px-4 py-3 tabular">
      {card.rows.map(row => (
        <li
          key={row.id}
          className="relative flex h-[34px] items-center gap-2 overflow-hidden rounded-[8px] bg-(--deck-track) pr-2.5 pl-1 text-[12px]"
        >
          <i
            aria-hidden
            className="absolute inset-y-0 left-0"
            style={{
              width: `${pct(row.pity, card.of)}%`,
              background: LUCK_FADE[luckOf(row.pity, card.of)],
            }}
          />
          <Tip
            content={<PullTip name={row.name} time={row.time} />}
            className="relative flex min-w-0 items-center gap-2"
          >
            <GameIcon
              icon={row.icon}
              label={row.name}
              className={cn("size-[26px] rounded-[7px] text-[10px]", iconTone(row.rank))}
            />
            <span className="truncate">{row.name}</span>
          </Tip>
          <span className="relative ml-auto flex items-center gap-1">
            <PullTag row={row} card={card} />
            <b className="w-7 text-right font-semibold text-[14px]">{row.pity}</b>
          </span>
        </li>
      ))}
    </ol>
  )
}
